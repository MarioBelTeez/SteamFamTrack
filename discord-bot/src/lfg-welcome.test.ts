import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildWelcomeDm,
  createLfgWelcomeTicker,
  type DmResult,
  type LfgWelcomeDeps,
} from "./lfg-welcome";

type Row = { id: string; discordUserId: string; kind: "solo" | "family" };

function fakeDeps(rows: Row[], send: (userId: string) => Promise<DmResult>) {
  const welcomed: string[] = [];
  const blocked: string[] = [];
  const sent: string[] = [];
  const deps: LfgWelcomeDeps = {
    listPending: async () => rows,
    markWelcomed: async (id) => {
      welcomed.push(id);
    },
    markBlocked: async (id) => {
      blocked.push(id);
    },
    sendDm: async (userId) => {
      sent.push(userId);
      return send(userId);
    },
  };
  return { deps, welcomed, blocked, sent };
}

const ROWS: Row[] = [
  { id: "p1", discordUserId: "111", kind: "solo" },
  { id: "p2", discordUserId: "222", kind: "family" },
];

describe("LFG welcome ticker", () => {
  it("marks delivered DMs as welcomed and DM-disabled users as blocked", async () => {
    const f = fakeDeps(ROWS, async (u) => (u === "111" ? "ok" : "blocked"));
    const result = await createLfgWelcomeTicker(f.deps)();
    assert.deepEqual(result, { sent: 1, blocked: 1, failed: 0, skipped: false });
    assert.deepEqual(f.welcomed, ["p1"]);
    assert.deepEqual(f.blocked, ["p2"]);
  });

  it("leaves rows untouched on transient errors so they retry next tick", async () => {
    const f = fakeDeps([ROWS[0]], async () => "error");
    const result = await createLfgWelcomeTicker(f.deps)();
    assert.deepEqual(result, { sent: 0, blocked: 0, failed: 1, skipped: false });
    assert.deepEqual(f.welcomed, []);
    assert.deepEqual(f.blocked, []);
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
      markWelcomed: async () => undefined,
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
      assert.ok(text.startsWith("You're in the SteamFT LFG pool."));
      assert.ok(!text.includes("—"));
      assert.ok(text.includes("https://steamft.com/lfg"));
    }
  });

  it("mentions listed seats for families", () => {
    assert.match(buildWelcomeDm("family"), /seat/i);
  });
});
