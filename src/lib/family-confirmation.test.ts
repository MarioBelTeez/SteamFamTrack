import { describe, it } from "node:test";
import assert from "node:assert/strict";

const {
  generateInviteToken,
  isInviteTokenShape,
  splitByConfirmation,
  decideConfirm,
  decideDecline,
  pruneConfirmations,
} = (await import(`./family-confirmation${".ts"}`)) as typeof import("./family-confirmation");

describe("generateInviteToken", () => {
  it("returns a fresh token of the expected shape each call", () => {
    const a = generateInviteToken();
    const b = generateInviteToken();
    assert.notEqual(a, b);
    assert.equal(isInviteTokenShape(a), true);
    assert.equal(isInviteTokenShape(b), true);
  });

  it("rejects values that are not a token", () => {
    assert.equal(isInviteTokenShape("short"), false);
    assert.equal(isInviteTokenShape(42), false);
    assert.equal(isInviteTokenShape("a".repeat(42) + "!"), false);
  });
});

describe("splitByConfirmation", () => {
  it("treats the owner and confirmed ids as confirmed, everyone else and unresolved ids as pending", () => {
    const m1 = { steamId64: "1", name: "Owner" };
    const m2 = { steamId64: "2", name: "Two" };
    const m3 = { steamId64: "3", name: "Three" };
    const m4 = { steamId64: null, name: "Unresolved" };
    const result = splitByConfirmation({
      ownerSteamId64: "1",
      members: [m1, m2, m3, m4],
      confirmedSteamIds: ["2"],
    });
    assert.deepEqual(result.confirmed, [m1, m2]);
    assert.deepEqual(result.pending, [m3, m4]);
  });
});

describe("decideConfirm", () => {
  const family = { ownerSteamId64: "1" };

  it("rejects an unknown or rotated link", () => {
    const r = decideConfirm({ family: null, viewerSteamId64: "2", activeSteamIds: ["2"], waitlistSteamIds: [] });
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.code, "invalid_link");
  });

  it("rejects an account that is not on the roster", () => {
    const r = decideConfirm({ family, viewerSteamId64: "9", activeSteamIds: ["1", "2"], waitlistSteamIds: ["3"] });
    assert.equal(!r.ok && r.code, "not_on_roster");
  });

  it("rejects a waitlisted account", () => {
    const r = decideConfirm({ family, viewerSteamId64: "3", activeSteamIds: ["1", "2"], waitlistSteamIds: ["3"] });
    assert.equal(!r.ok && r.code, "waitlisted");
  });

  it("accepts an active roster member", () => {
    assert.deepEqual(
      decideConfirm({ family, viewerSteamId64: "2", activeSteamIds: ["1", "2"], waitlistSteamIds: [] }),
      { ok: true },
    );
  });

  it("accepts the owner when on the active roster", () => {
    assert.deepEqual(
      decideConfirm({ family, viewerSteamId64: "1", activeSteamIds: ["1", "2"], waitlistSteamIds: [] }),
      { ok: true },
    );
  });

  it("uses plain error sentences without em-dashes", () => {
    const r = decideConfirm({ family: null, viewerSteamId64: "2", activeSteamIds: [], waitlistSteamIds: [] });
    assert.equal(!r.ok && r.error.includes(String.fromCharCode(0x2014)), false);
  });
});

describe("decideDecline", () => {
  it("rejects someone who is not an active member", () => {
    const r = decideDecline({ ownerSteamId64: "1", viewerSteamId64: "9", activeSteamIds: ["1", "2"] });
    assert.equal(!r.ok && r.code, "not_a_member");
  });

  it("does not let the owner decline their own family", () => {
    const r = decideDecline({ ownerSteamId64: "1", viewerSteamId64: "1", activeSteamIds: ["1", "2"] });
    assert.equal(!r.ok && r.code, "is_owner");
  });

  it("lets a non-owner active member remove themselves", () => {
    assert.deepEqual(decideDecline({ ownerSteamId64: "1", viewerSteamId64: "2", activeSteamIds: ["1", "2"] }), { ok: true });
  });
});

describe("pruneConfirmations", () => {
  it("returns confirmed ids that are no longer active members", () => {
    assert.deepEqual(pruneConfirmations(["1", "2", "3"], ["2"]), ["1", "3"]);
  });

  it("returns nothing when there is nothing confirmed", () => {
    assert.deepEqual(pruneConfirmations([], ["2"]), []);
  });
});

const { keepPreviousSteamIds, soloPoolBlocker } = (await import(
  `./family-confirmation${".ts"}`
)) as typeof import("./family-confirmation");

describe("keepPreviousSteamIds", () => {
  it("reuses the stored id when a vanity input fails to resolve, so a Steam hiccup cannot drop consent", () => {
    const resolved = [
      { steamUrlOrId: "steamcommunity.com/id/kevin", steamId64: null },
      { steamUrlOrId: "76561198000000002", steamId64: "76561198000000002" },
      { steamUrlOrId: "brand-new-vanity", steamId64: null },
    ];
    const previous = [
      { steam_input: "steamcommunity.com/id/kevin", steam_id64: "76561198000000001" },
      { steam_input: "someone-removed", steam_id64: "76561198000000009" },
    ];
    assert.deepEqual(
      keepPreviousSteamIds(resolved, previous).map((m) => m.steamId64),
      ["76561198000000001", "76561198000000002", null]
    );
  });

  it("matches on the trimmed input", () => {
    const out = keepPreviousSteamIds(
      [{ steamUrlOrId: "  kevin  ", steamId64: null }],
      [{ steam_input: "kevin", steam_id64: "1" }]
    );
    assert.equal(out[0].steamId64, "1");
  });
});

describe("soloPoolBlocker", () => {
  it("allows the solo pool when the account has no family", () => {
    assert.equal(soloPoolBlocker({ confirmedMember: false, unconfirmedFamilies: [] }), null);
  });

  it("blocks a confirmed member", () => {
    assert.equal(soloPoolBlocker({ confirmedMember: true, unconfirmedFamilies: [] })?.code, "already_in_family");
  });

  it("blocks until an unconfirmed seat is resolved, naming the family", () => {
    const r = soloPoolBlocker({
      confirmedMember: false,
      unconfirmedFamilies: [{ familyId: "f", familyName: "Abou Ali" }],
    });
    assert.equal(r?.code, "unconfirmed_family");
    assert.ok(r?.error.includes("Abou Ali"));
    assert.equal(r?.error.includes(String.fromCharCode(0x2014)), false);
  });
});
