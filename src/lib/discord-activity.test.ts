import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { activityImageUrl } = (await import(
  `./discord-activity${".ts"}`
)) as typeof import("./discord-activity");

describe("activityImageUrl", () => {
  it("sends mapped Steam pictures through Discord's own address", () => {
    assert.equal(
      activityImageUrl("https://avatars.steamstatic.com/abc_full.jpg", true),
      "/steam-avatars/abc_full.jpg"
    );
    assert.equal(
      activityImageUrl("https://shared.akamai.steamstatic.com/a/1/header.jpg?t=5", true),
      "/steam-fastly/a/1/header.jpg?t=5"
    );
  });

  it("gives nothing for pictures Discord would block, so the initial shows instead", () => {
    assert.equal(activityImageUrl("https://example.com/a.jpg", true), undefined);
    assert.equal(activityImageUrl("not a url", true), undefined);
  });

  it("leaves addresses alone on the website", () => {
    assert.equal(activityImageUrl("https://example.com/a.jpg", false), "https://example.com/a.jpg");
    assert.equal(activityImageUrl(undefined, false), undefined);
  });
});
