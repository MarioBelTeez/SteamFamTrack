import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { authErrorMessage, shouldShowStartScreen } = (await import(
  `./start-screen${".ts"}`
)) as typeof import("./start-screen");

const BASE = {
  hasActiveRoster: false,
  hasInitialFamily: false,
  isDiscordActivity: false,
  startChoice: null,
  hasSavedFamilies: false,
} as const;

describe("shouldShowStartScreen", () => {
  it("shows for a visitor with nothing loaded", () => {
    assert.equal(shouldShowStartScreen(BASE), true);
  });
  it("hides when a roster is loaded", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, hasActiveRoster: true }), false);
  });
  it("hides on a shared family page", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, hasInitialFamily: true }), false);
  });
  it("hides inside the Discord Activity", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, isDiscordActivity: true }), false);
  });
  it("hides once the visitor chose to track", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, startChoice: "track" }), false);
  });
  it("hides for returning users with saved or waitlisted families", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, hasSavedFamilies: true }), false);
  });
});

describe("authErrorMessage", () => {
  it("explains a cancelled Discord consent", () => {
    assert.match(authErrorMessage("discord_cancelled") ?? "", /cancel/i);
  });
  it("covers Steam and Discord failures", () => {
    assert.ok(authErrorMessage("steam_failed"));
    assert.ok(authErrorMessage("discord_failed"));
    assert.ok(authErrorMessage("discord_state_invalid"));
    assert.ok(authErrorMessage("discord_link_failed"));
    assert.ok(authErrorMessage("discord_rate_limited"));
    assert.ok(authErrorMessage("db_unavailable"));
  });
  it("returns null for no code and a generic message for unknown codes", () => {
    assert.equal(authErrorMessage(null), null);
    assert.ok(authErrorMessage("something_new"));
  });
  it("never uses em-dashes", () => {
    for (const c of ["discord_cancelled", "steam_failed", "x"]) {
      assert.ok(!(authErrorMessage(c) ?? "").includes("—"));
    }
  });
});

const { HAS_FAMILY_STORAGE_KEY, START_HOLD_ATTR, buildStartScreenInitScript, responseHasSavedFamily } =
  (await import(`./start-screen${".ts"}`)) as typeof import("./start-screen");

/** Runs the inline head script against a fake browser and reports whether it set the hold attribute. */
function runInitScript(opts: { search?: string; hostname?: string; flag?: string | null; throwOnStorage?: boolean }) {
  const attrs = new Map<string, string>();
  const fakeWindow = {
    location: { search: opts.search ?? "", hostname: opts.hostname ?? "steamft.com" },
    localStorage: {
      getItem: (k: string) => {
        if (opts.throwOnStorage) throw new Error("blocked");
        return k === HAS_FAMILY_STORAGE_KEY ? (opts.flag ?? null) : null;
      },
    },
  };
  const fakeDocument = { documentElement: { setAttribute: (k: string, v: string) => attrs.set(k, v) } };
  new Function("window", "document", "localStorage", "location", buildStartScreenInitScript())(
    fakeWindow,
    fakeDocument,
    fakeWindow.localStorage,
    fakeWindow.location
  );
  return attrs.has(START_HOLD_ATTR);
}

describe("buildStartScreenInitScript", () => {
  it("lets a first-time visitor see the start screen straight away", () => {
    assert.equal(runInitScript({}), false);
  });
  it("holds the start screen for a returning visitor whose account has a family", () => {
    assert.equal(runInitScript({ flag: "1" }), true);
  });
  it("does not hold for a visitor whose flag says no family", () => {
    assert.equal(runInitScript({ flag: "0" }), false);
  });
  it("holds when coming back from sign-in to the track step", () => {
    assert.equal(runInitScript({ search: "?start=track" }), true);
  });
  it("holds inside the Discord Activity", () => {
    assert.equal(runInitScript({ search: "?frame_id=abc" }), true);
    assert.equal(runInitScript({ hostname: "123.discordsays.com" }), true);
  });
  it("never throws when storage is blocked", () => {
    assert.equal(runInitScript({ throwOnStorage: true }), false);
  });
});

describe("responseHasSavedFamily", () => {
  it("is true for an active family or any waitlist entry", () => {
    assert.equal(responseHasSavedFamily({ activeFamily: { slug: "x" } }), true);
    assert.equal(responseHasSavedFamily({ waitlistedIn: [{ slug: "y" }] }), true);
  });
  it("is false for a signed-out or family-less response", () => {
    assert.equal(responseHasSavedFamily({}), false);
    assert.equal(responseHasSavedFamily({ activeFamily: null, waitlistedIn: [] }), false);
  });
});

describe("the head script for a returning visitor", () => {
  const run = (pathname: string, flag: string, hostname = "steamft.com") => {
    const style = new Map<string, string>();
    const asked: string[] = [];
    const saved: Record<string, string> = { sft_has_family: flag, sft_family_name: 'The "Boys"' };
    const win = {
      location: { search: "", hostname, pathname },
      localStorage: { getItem: (k: string) => saved[k] ?? null },
    };
    const doc = {
      documentElement: {
        setAttribute: () => {},
        style: { setProperty: (k: string, v: string) => style.set(k, v) },
      },
    };
    new Function("window", "document", "fetch", buildStartScreenInitScript(["/", "/games"]))(win, doc, (url: string) => {
      asked.push(url);
      return Promise.resolve();
    });
    return { asked, name: style.get("--sft-family") };
  };
  it("names the family and asks who they are straight away on a dashboard page", () => {
    assert.deepEqual(run("/games", "1"), { asked: ["/api/me/families"], name: '"The \\"Boys\\""' });
  });
  it("does nothing for new visitors, other pages, or inside Discord", () => {
    assert.deepEqual(run("/", "0").asked, []);
    assert.deepEqual(run("/leaderboards", "1").asked, []);
    assert.deepEqual(run("/", "1", "x.discordsays.com").asked, []);
  });
});
