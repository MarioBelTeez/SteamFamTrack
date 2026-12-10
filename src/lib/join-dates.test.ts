import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { validateJoinDates, latestAllowedJoinDate } = (await import(`./join-dates${".ts"}`)) as typeof import("./join-dates");

const TODAY = "2026-12-10";

describe("validateJoinDates", () => {
  it("accepts members that all have a real past date", () => {
    assert.deepEqual(
      validateJoinDates(
        [
          { name: "A", joinDate: "2025-01-05" },
          { name: "B", joinDate: "2024-02-29" },
        ],
        TODAY
      ),
      { ok: true }
    );
  });

  it("accepts today", () => {
    assert.deepEqual(validateJoinDates([{ name: "A", joinDate: TODAY }], TODAY), { ok: true });
  });

  for (const blank of [undefined, null, "", "   "]) {
    it(`rejects a blank date (${JSON.stringify(blank)})`, () => {
      const r = validateJoinDates([{ name: "Blank", joinDate: blank }], TODAY);
      assert.equal(r.ok, false);
      assert.deepEqual(!r.ok && r.names, ["Blank"]);
    });
  }

  for (const bad of ["2026-02-30", "2026-13-40", "26-01-05"]) {
    it(`rejects an impossible or malformed date (${bad})`, () => {
      const r = validateJoinDates([{ name: "Bad", joinDate: bad }], TODAY);
      assert.equal(r.ok, false);
      assert.deepEqual(!r.ok && r.names, ["Bad"]);
    });
  }

  it("rejects a date in the future", () => {
    const r = validateJoinDates([{ name: "Future", joinDate: "2027-01-01" }], TODAY);
    assert.deepEqual(!r.ok && r.names, ["Future"]);
  });

  it("names exactly the members that need fixing, in a message without em-dashes", () => {
    const r = validateJoinDates(
      [
        { name: "Ok1", joinDate: "2025-03-01" },
        { name: "Missing", joinDate: "" },
        { name: "Ok2", joinDate: "2025-04-01" },
        { name: "Wrong", joinDate: "2026-02-30" },
      ],
      TODAY
    );
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.deepEqual(r.names, ["Missing", "Wrong"]);
    assert.ok(r.error.includes("Missing") && r.error.includes("Wrong"));
    assert.equal(r.error.includes(String.fromCharCode(0x2014)), false);
  });
});

describe("latestAllowedJoinDate", () => {
  it("allows one day past the UTC date so people ahead of UTC can enter their local today", () => {
    assert.equal(latestAllowedJoinDate(new Date("2026-12-10T23:30:00Z")), "2026-12-11");
    assert.equal(latestAllowedJoinDate(new Date("2026-12-31T05:00:00Z")), "2027-01-01");
  });
});
