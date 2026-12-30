import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { currentSlug, renamedSlug, slugBase } = (await import(
  `./family-slug${".ts"}`
)) as typeof import("./family-slug");

describe("renamedSlug", () => {
  it("takes the new name and keeps the code", () => {
    assert.equal(renamedSlug("abou-ali-7af0", "Teez Familia"), "teez-familia-7af0");
  });
  it("still works for a name without latin letters", () => {
    assert.equal(renamedSlug("abou-ali-7af0", "عائلة"), "family-7af0");
  });
  it("leaves a link without a code alone", () => {
    assert.equal(renamedSlug("old-family", "New"), "old-family");
  });
  it("never leaves a dash hanging when a long name is cut", () => {
    assert.doesNotMatch(slugBase("a".repeat(31) + " bcd"), /-$/);
  });
});

/** Just enough of the database client for the two lookups. */
const fakeDb = (slugs: string[]) =>
  ({
    from: () => ({
      select: () => ({
        eq: (_: string, value: string) => ({
          maybeSingle: async () => ({
            data: slugs.includes(value) ? { slug: value } : null,
            error: null,
          }),
        }),
        like: (_: string, pattern: string) => ({
          limit: async (n: number) => ({
            data: slugs.filter((s) => s.endsWith(pattern.slice(1))).slice(0, n).map((slug) => ({ slug })),
            error: null,
          }),
        }),
      }),
    }),
  }) as unknown as Parameters<typeof currentSlug>[0];

describe("currentSlug", () => {
  const db = fakeDb(["teez-familia-7af0", "one-beef", "two-beef"]);
  it("finds a family by today's link and by an old one", async () => {
    assert.equal(await currentSlug(db, "teez-familia-7af0"), "teez-familia-7af0");
    assert.equal(await currentSlug(db, "abou-ali-7af0"), "teez-familia-7af0");
  });
  it("prefers the exact link, and never guesses between two", async () => {
    assert.equal(await currentSlug(db, "one-beef"), "one-beef");
    assert.equal(await currentSlug(db, "three-beef"), null);
  });
  it("finds nothing for an unknown or odd link", async () => {
    assert.equal(await currentSlug(db, "abou-ali-0000"), null);
    assert.equal(await currentSlug(db, "%"), null);
  });
});
