import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { replacementSeat, suggestWeakest, parseReplacementInput, shouldNotifyMember } = (await import(
  `./lfg-replace${".ts"}`
)) as typeof import("./lfg-replace");

const TODAY = "2026-12-11";

describe("replacementSeat", () => {
  it("unlocks one year after the replaced member joined", () => {
    assert.deepEqual(replacementSeat("2026-06-01", TODAY), { unlocksOn: "2027-06-01" });
  });

  it("is free now when the year is already up", () => {
    assert.deepEqual(replacementSeat("2025-12-11", TODAY), { unlocksOn: null });
    assert.deepEqual(replacementSeat("2020-01-01", TODAY), { unlocksOn: null });
  });

  it("is not free until the day after the anniversary has passed", () => {
    assert.deepEqual(replacementSeat("2025-12-12", TODAY), { unlocksOn: "2026-12-12" });
  });
});

describe("suggestWeakest", () => {
  it("picks the active member with the lowest share", () => {
    assert.equal(
      suggestWeakest(
        [
          { steamId64: "1", sharePercent: 40 },
          { steamId64: "2", sharePercent: 9 },
          { steamId64: "3", sharePercent: 25 },
        ],
        ["1", "2", "3"]
      ),
      "2"
    );
  });

  it("ignores entries that are not active members", () => {
    assert.equal(
      suggestWeakest(
        [
          { steamId64: "gone", sharePercent: 1 },
          { steamId64: "1", sharePercent: 30 },
          { steamId64: "2", sharePercent: 20 },
        ],
        ["1", "2"]
      ),
      "2"
    );
  });

  it("returns null when fewer than two members have a share", () => {
    assert.equal(suggestWeakest([{ steamId64: "1", sharePercent: 10 }], ["1", "2"]), null);
    assert.equal(suggestWeakest([], ["1", "2"]), null);
    assert.equal(
      suggestWeakest(
        [
          { steamId64: "1", sharePercent: null },
          { steamId64: "2", sharePercent: 5 },
        ],
        ["1", "2"]
      ),
      null
    );
  });

  it("breaks ties in roster order", () => {
    assert.equal(
      suggestWeakest(
        [
          { steamId64: "b", sharePercent: 10 },
          { steamId64: "a", sharePercent: 10 },
        ],
        ["a", "b"]
      ),
      "a"
    );
  });
});

describe("shouldNotifyMember", () => {
  const base = { optedIn: true, targetId: "3", previousTargetId: null as string | null, ownerId: "1" };

  it("tells a newly chosen member when the owner opted in", () => {
    assert.equal(shouldNotifyMember(base), true);
  });

  it("does not tell anyone when the owner did not opt in", () => {
    assert.equal(shouldNotifyMember({ ...base, optedIn: false }), false);
  });

  it("does not tell the same member again when the owner re-saves the listing", () => {
    assert.equal(shouldNotifyMember({ ...base, previousTargetId: "3" }), false);
  });

  it("tells the new member when the owner switches to someone else", () => {
    assert.equal(shouldNotifyMember({ ...base, previousTargetId: "2" }), true);
  });

  it("never tells the owner about their own seat", () => {
    assert.equal(shouldNotifyMember({ ...base, targetId: "1" }), false);
  });
});

describe("parseReplacementInput", () => {
  const six = ["1", "2", "3", "4", "5", "6"].map((id) => ({ steamId64: id }));

  it("accepts a member of a full family and defaults notify to false", () => {
    assert.deepEqual(parseReplacementInput({ replaceSteamId64: "3" }, { activeMembers: six }), {
      replaceSteamId64: "3",
      notify: false,
    });
  });

  it("keeps notify when the owner opted in", () => {
    assert.deepEqual(
      parseReplacementInput({ replaceSteamId64: "3", notify: true }, { activeMembers: six }),
      { replaceSteamId64: "3", notify: true }
    );
  });

  it("refuses a family that is not full", () => {
    const result = parseReplacementInput({ replaceSteamId64: "1" }, { activeMembers: six.slice(0, 5) });
    assert.ok("error" in result);
  });

  it("refuses someone who is not on the roster, and a missing or non-string ID", () => {
    assert.ok("error" in parseReplacementInput({ replaceSteamId64: "999" }, { activeMembers: six }));
    assert.ok("error" in parseReplacementInput({}, { activeMembers: six }));
    assert.ok("error" in parseReplacementInput({ replaceSteamId64: 3 }, { activeMembers: six }));
    assert.ok("error" in parseReplacementInput(null, { activeMembers: six }));
  });
});
