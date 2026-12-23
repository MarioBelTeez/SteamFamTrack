import { describe, it } from "node:test";
import assert from "node:assert/strict";

const {
  activeLockedSlots,
  daysUntilUnlock,
  isSlotStillLocked,
  lockedSlotFromMember,
  parseLockedSlots,
  remainingSeatCount,
  unlockDateFromJoinDate,
} = (await import(`./locked-slots${".ts"}`)) as typeof import("./locked-slots");

describe("locked-slots", () => {
  const now = new Date("2026-12-23T12:00:00.000Z");

  it("computes unlock date as 1 year after join date", () => {
    assert.equal(unlockDateFromJoinDate("2026-06-15"), "2027-06-15");
    assert.equal(unlockDateFromJoinDate("not-a-date"), null);
  });

  it("creates a locked slot only when the member joined less than 1 year ago", () => {
    const locked = lockedSlotFromMember(
      { id: "m1", name: "Rocker6600", joinDate: "2026-04-10" },
      "76561198000000006",
      now
    );
    assert.ok(locked);
    assert.equal(locked.formerName, "Rocker6600");
    assert.equal(locked.unlocksAt, "2027-04-10");
    assert.equal(isSlotStillLocked(locked.unlocksAt, now), true);
    assert.ok(daysUntilUnlock(locked.unlocksAt, now) > 100);

    // Joined > 1 year ago -> immediately free on Steam, no lock needed
    assert.equal(
      lockedSlotFromMember(
        { id: "m2", name: "OldMember", joinDate: "2025-01-01" },
        undefined,
        now
      ),
      null
    );
  });

  it("counts active locked slots against the 6-seat cap and drops expired ones", () => {
    const slots = parseLockedSlots([
      { id: "l1", formerName: "Rocker6600", joinDate: "2026-06-01" }, // unlocks 2027-06-01 (active)
      { id: "l2", formerName: "Expired", joinDate: "2025-01-01" }, // unlocks 2026-01-01 (expired)
    ]);
    assert.equal(activeLockedSlots(slots, now).length, 1);
    assert.equal(remainingSeatCount(5, slots, now), 0); // 5 active + 1 locked = 6/6
    assert.equal(remainingSeatCount(4, slots, now), 1); // 4 active + 1 locked = 5/6
  });
});
