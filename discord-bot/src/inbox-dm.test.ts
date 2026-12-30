import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_INBOX_DM_ATTEMPTS,
  buildInboxDm,
  createInboxDmTicker,
  parseInboxDmType,
  type InboxDmDeps,
  type PendingInboxDm,
} from "./inbox-dm";
import type { DmResult } from "./lfg-welcome";

function fakeDeps(
  rows: PendingInboxDm[],
  opts: {
    send?: (userId: string) => Promise<DmResult>;
    recipient?: (steamId64: string) => { discordUserId: string } | null;
    claimable?: (id: string) => boolean;
    recipientThrows?: boolean;
  } = {}
) {
  const calls: string[] = [];
  const sent: string[] = [];
  const marks = { sent: [] as string[], skipped: [] as string[], blocked: [] as string[], released: [] as string[] };
  const deps: InboxDmDeps = {
    listPending: async () => rows,
    resolveRecipient: async (steamId64) => {
      calls.push(`resolve:${steamId64}`);
      if (opts.recipientThrows) throw new Error("db down");
      return opts.recipient ? opts.recipient(steamId64) : { discordUserId: "d-" + steamId64 };
    },
    claim: async (id) => {
      const ok = opts.claimable ? opts.claimable(id) : true;
      calls.push(`claim:${id}:${ok}`);
      return ok;
    },
    release: async (id) => {
      marks.released.push(id);
    },
    markSent: async (id) => {
      marks.sent.push(id);
    },
    markSkipped: async (id) => {
      marks.skipped.push(id);
    },
    markBlocked: async (id) => {
      marks.blocked.push(id);
    },
    sendDm: async (userId) => {
      calls.push(`send:${userId}`);
      sent.push(userId);
      return opts.send ? opts.send(userId) : "ok";
    },
  };
  return { deps, calls, sent, marks };
}

const ROW: PendingInboxDm = { id: "i1", steamId64: "s1", type: "waitlist_added", attempts: 0 };

describe("inbox DM ticker", () => {
  it("claims, then resolves the recipient, then sends, then marks sent", async () => {
    const f = fakeDeps([ROW]);
    const result = await createInboxDmTicker(f.deps)();
    assert.deepEqual(f.calls, ["claim:i1:true", "resolve:s1", "send:d-s1"]);
    assert.deepEqual(f.marks.sent, ["i1"]);
    assert.deepEqual(result, { sent: 1, skippedItems: 0, blocked: 0, failed: 0, skipped: false });
  });

  it("skips people with no linked Discord or who are not in BelTeez Studio, without sending", async () => {
    const f = fakeDeps([ROW], { recipient: () => null });
    const result = await createInboxDmTicker(f.deps)();
    assert.deepEqual(f.sent, []);
    assert.deepEqual(f.marks.skipped, ["i1"]);
    assert.deepEqual(f.marks.released, []);
    assert.equal(result.skippedItems, 1);
  });

  it("does not resolve or send when another process already claimed the row", async () => {
    const f = fakeDeps([ROW], { claimable: () => false });
    const result = await createInboxDmTicker(f.deps)();
    assert.deepEqual(f.calls, ["claim:i1:false"]);
    assert.equal(result.sent, 0);
  });

  it("marks DM-disabled users as blocked and never retries them", async () => {
    const f = fakeDeps([ROW], { send: async () => "blocked" });
    const result = await createInboxDmTicker(f.deps)();
    assert.deepEqual(f.marks.blocked, ["i1"]);
    assert.deepEqual(f.marks.released, []);
    assert.equal(result.blocked, 1);
  });

  it("releases a transient failure for retry until the attempt limit, then blocks it", async () => {
    const retry = fakeDeps([{ ...ROW, attempts: MAX_INBOX_DM_ATTEMPTS - 2 }], { send: async () => "error" });
    const r1 = await createInboxDmTicker(retry.deps)();
    assert.deepEqual(retry.marks.released, ["i1"]);
    assert.deepEqual(retry.marks.blocked, []);
    assert.equal(r1.failed, 1);

    const last = fakeDeps([{ ...ROW, attempts: MAX_INBOX_DM_ATTEMPTS - 1 }], { send: async () => "error" });
    await createInboxDmTicker(last.deps)();
    assert.deepEqual(last.marks.blocked, ["i1"]);
    assert.deepEqual(last.marks.released, []);
  });

  it("releases the row for retry, without throwing, when the recipient lookup fails", async () => {
    const f = fakeDeps([ROW], { recipientThrows: true });
    const result = await createInboxDmTicker(f.deps)();
    assert.deepEqual(f.marks.released, ["i1"]);
    assert.deepEqual(f.sent, []);
    assert.equal(result.failed, 1);
  });

  it("blocks the row instead of retrying forever when the recipient lookup keeps failing", async () => {
    const f = fakeDeps([{ ...ROW, attempts: MAX_INBOX_DM_ATTEMPTS - 1 }], { recipientThrows: true });
    await createInboxDmTicker(f.deps)();
    assert.deepEqual(f.marks.blocked, ["i1"]);
    assert.deepEqual(f.marks.released, []);
  });

  it("skips a tick that starts while another is still running", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const f = fakeDeps([ROW], { send: async () => (await gate, "ok") });
    const tick = createInboxDmTicker(f.deps);
    const first = tick();
    const second = await tick();
    assert.equal(second.skipped, true);
    release();
    const firstResult = await first;
    assert.equal(firstResult.sent, 1);
  });
});

describe("parseInboxDmType", () => {
  it("knows the two types this bot has a message for", () => {
    assert.equal(parseInboxDmType("waitlist_added"), "waitlist_added");
    assert.equal(parseInboxDmType("replacement_notice"), "replacement_notice");
  });

  it("has the family page notice, which names no family", () => {
    assert.equal(parseInboxDmType("family_public"), "family_public");
    assert.match(buildInboxDm("family_public"), /keeps it private.*https:\/\/steamft\.com$/);
  });

  it("accepts match_offer and match_revealed, and returns null for any other unknown type", () => {
    assert.equal(parseInboxDmType("match_offer"), "match_offer");
    assert.equal(parseInboxDmType("match_revealed"), "match_revealed");
    assert.equal(parseInboxDmType("unknown_future_type"), null);
    assert.equal(parseInboxDmType(""), null);
    assert.equal(parseInboxDmType(undefined), null);
    assert.equal(parseInboxDmType(42), null);
  });
});

describe("buildInboxDm for a replacement notice", () => {
  it("is the same generic pointer the site uses, with no mention of replacing", () => {
    const text = buildInboxDm("replacement_notice");
    assert.equal(
      text,
      "You have a new notice about your Steam Family on SteamFT. Open the site to read it: https://steamft.com"
    );
    assert.ok(!/replac/i.test(text));
    assert.ok(!text.includes(String.fromCharCode(0x2014)));
  });
});

describe("buildInboxDm", () => {
  it("is the generic waitlist pointer: links to the site, no em-dash", () => {
    const text = buildInboxDm("waitlist_added");
    assert.equal(
      text,
      "Someone added you to a Steam Family waitlist on SteamFT. Open the site to review it or remove yourself: https://steamft.com"
    );
    assert.ok(!text.includes("—"));
  });

  it("matches the site's generic match_offer and match_revealed strings", () => {
    const offer = buildInboxDm("match_offer");
    assert.equal(
      offer,
      "You have a new LFG match on SteamFT. Open the site to see it and answer: https://steamft.com"
    );
    assert.ok(!offer.includes("—"));

    const revealed = buildInboxDm("match_revealed");
    assert.equal(
      revealed,
      "Both of you said yes on SteamFT. Open the site to see how to reach each other: https://steamft.com"
    );
    assert.ok(!revealed.includes("—"));
  });
});
