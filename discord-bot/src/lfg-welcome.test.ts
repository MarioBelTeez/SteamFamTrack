import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_WELCOME_ATTEMPTS,
  buildWelcomeDm,
  createLfgWelcomeTicker,
  type DmResult,
  type LfgWelcomeDeps,
  type PendingWelcome,
} from "./lfg-welcome";

function fakeDeps(
  rows: PendingWelcome[],
  send: (userId: string) => Promise<DmResult>,
  opts: { claimable?: (id: string) => boolean } = {}
) {
  const claimed: string[] = [];
  const released: string[] = [];
  const blocked: string[] = [];
  const sent: string[] = [];
  const deps: LfgWelcomeDeps = {
    listPending: async () => rows,
    claim: async (id) => {
      const ok = opts.claimable ? opts.claimable(id) : true;
      if (ok) claimed.push(id);
      return ok;
    },
    release: async (id) => {
      released.push(id);
    },
    markBlocked: async (id) => {
      blocked.push(id);
    },
    sendDm: async (userId) => {
      sent.push(userId);
      return send(userId);
    },
  };
  return { deps, claimed, released, blocked, sent };
}

const ROWS: PendingWelcome[] = [
  { id: "p1", discordUserId: "111", kind: "solo", attempts: 0 },
  { id: "p2", discordUserId: "222", kind: "family", attempts: 0 },
];

describe("LFG welcome ticker", () => {
  it("claims before sending and marks DM-disabled users as blocked", async () => {
    const f = fakeDeps(ROWS, async (u) => (u === "111" ? "ok" : "blocked"));
    const result = await createLfgWelcomeTicker(f.deps)();
    assert.deepEqual(result, { sent: 1, blocked: 1, failed: 0, skipped: false });
    assert.deepEqual(f.claimed, ["p1", "p2"]);
    assert.deepEqual(f.blocked, ["p2"]);
    assert.deepEqual(f.released, []);
  });

  it("does not send when another process already claimed the row", async () => {
    const f = fakeDeps([ROWS[0]], async () => "ok", { claimable: () => false });
    const result = await createLfgWelcomeTicker(f.deps)();
    assert.deepEqual(f.sent, []);
    assert.equal(result.sent, 0);
  });

  it("releases the claim on transient errors so the row retries later", async () => {
    const f = fakeDeps([ROWS[0]], async () => "error");
    const result = await createLfgWelcomeTicker(f.deps)();
    assert.deepEqual(result, { sent: 0, blocked: 0, failed: 1, skipped: false });
    assert.deepEqual(f.released, ["p1"]);
    assert.deepEqual(f.blocked, []);
  });

  it("gives up and marks the profile blocked after the last attempt fails", async () => {
    const row = { ...ROWS[0], attempts: MAX_WELCOME_ATTEMPTS - 1 };
    const f = fakeDeps([row], async () => "error");
    const result = await createLfgWelcomeTicker(f.deps)();
    assert.deepEqual(f.blocked, ["p1"]);
    assert.deepEqual(f.released, []);
    assert.equal(result.failed, 1);
  });

  it("skips a tick that starts while the previous one is still running", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const f = fakeDeps([ROWS[0]], async () => {
      await gate;
      return "ok";
    });
    const tick = createLfgWelcomeTicker(f.deps);
    const first = tick();
    const second = await tick();
    assert.equal(second.skipped, true);
    release();
    const firstResult = await first;
    assert.equal(firstResult.sent, 1);
    assert.deepEqual(f.sent, ["111"]);

    const third = await tick();
    assert.equal(third.skipped, false);
  });

  it("recovers the in-flight guard after a dependency throws", async () => {
    const deps: LfgWelcomeDeps = {
      listPending: async () => {
        throw new Error("db down");
      },
      claim: async () => true,
      release: async () => undefined,
      markBlocked: async () => undefined,
      sendDm: async () => "ok",
    };
    const tick = createLfgWelcomeTicker(deps);
    await assert.rejects(tick());
    const next = await tick().catch(() => ({ skipped: false }));
    assert.equal(next.skipped, false);
  });
});

describe("buildWelcomeDm", () => {
  it("opens with the pool confirmation and has no em-dashes", () => {
    for (const kind of ["solo", "family"] as const) {
      const text = buildWelcomeDm(kind);
      assert.ok(text.startsWith("You are now on the SteamFT list for finding a Steam Family."));
      assert.ok(!text.includes("—"));
      assert.ok(text.includes("https://steamft.com/lfg"));
    }
  });

  it("mentions listed seats for families", () => {
    assert.match(buildWelcomeDm("family"), /seat/i);
  });
});
