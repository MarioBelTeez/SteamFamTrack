import { describe, it } from "node:test";
import assert from "node:assert/strict";

const {
  clampText,
  fetchArtAsDataUri,
  fetchArtMap,
  formatCardHours,
  formatCardMoney,
  isAllowedArtUrl,
  monogram,
  parseProfileRegion,
  parseProfileView,
  steamArtCandidates,
} = (await import(`./profile-card${".ts"}`)) as typeof import("./profile-card");

function imageResponse(bytes = 8, type = "image/jpeg"): Response {
  return new Response(new Uint8Array(bytes).fill(7), {
    status: 200,
    headers: { "content-type": type },
  });
}

describe("parseProfileView / parseProfileRegion", () => {
  it("accepts known views case-insensitively and defaults to overview", () => {
    assert.equal(parseProfileView("VALUE"), "value");
    assert.equal(parseProfileView("played"), "played");
    assert.equal(parseProfileView("nope"), "overview");
    assert.equal(parseProfileView(null), "overview");
  });

  it("accepts the six supported regions and defaults to ma", () => {
    for (const r of ["ma", "us", "eu", "gb", "br", "jp"]) {
      assert.equal(parseProfileRegion(r), r);
    }
    assert.equal(parseProfileRegion("JP"), "jp");
    assert.equal(parseProfileRegion("xx"), "ma");
    assert.equal(parseProfileRegion(undefined), "ma");
  });
});

describe("formatting helpers", () => {
  it("formats money per region with grouping", () => {
    assert.equal(formatCardMoney(1234.5, "us"), "$1,234.50");
    assert.equal(formatCardMoney(9.99, "eu"), "€9.99");
    assert.equal(formatCardMoney(4980.4, "jp"), "¥4,980");
    assert.equal(formatCardMoney(Number.NaN, "br"), "R$0.00");
  });

  it("formats hours compactly", () => {
    assert.equal(formatCardHours(12.34), "12.3h");
    assert.equal(formatCardHours(1520.7), "1,521h");
  });

  it("clamps long names with an ellipsis", () => {
    assert.equal(clampText("Short", 10), "Short");
    assert.equal(clampText("A very long game title", 10), "A very lo…");
  });

  it("builds monograms for placeholders", () => {
    assert.equal(monogram("Counter-Strike 2"), "CS");
    assert.equal(monogram("Terraria"), "TE");
    assert.equal(monogram("!!!"), "?");
  });
});

describe("steamArtCandidates / isAllowedArtUrl", () => {
  it("puts the preferred URL first and de-duplicates mirrors", () => {
    const preferred =
      "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/header.jpg";
    const list = steamArtCandidates(730, preferred);
    assert.equal(list[0], preferred);
    assert.equal(new Set(list).size, list.length);
    assert.ok(list.some((u) => u.includes("cdn.cloudflare.steamstatic.com")));
    assert.ok(list.some((u) => u.includes("capsule_231x87")));
  });

  it("returns nothing for invalid appids", () => {
    assert.deepEqual(steamArtCandidates(0), []);
    assert.deepEqual(steamArtCandidates(-5), []);
  });

  it("only allows https Steam CDN hosts", () => {
    assert.ok(isAllowedArtUrl("https://avatars.steamstatic.com/abc_full.jpg"));
    assert.ok(isAllowedArtUrl("https://cdn.cloudflare.steamstatic.com/x.jpg"));
    assert.equal(isAllowedArtUrl("http://cdn.cloudflare.steamstatic.com/x.jpg"), false);
    assert.equal(isAllowedArtUrl("https://evil.example.com/steamstatic.com.jpg"), false);
    assert.equal(isAllowedArtUrl("https://steamstatic.com.evil.io/x.jpg"), false);
    assert.equal(isAllowedArtUrl("not a url"), false);
  });
});

describe("fetchArtAsDataUri", () => {
  it("falls through failed mirrors to the first working image", async () => {
    const calls: string[] = [];
    const fakeFetch = async (url: string) => {
      calls.push(url);
      if (url.includes("fastly")) return new Response("missing", { status: 404 });
      return imageResponse(4);
    };
    const uri = await fetchArtAsDataUri(steamArtCandidates(10), fakeFetch);
    assert.ok(uri?.startsWith("data:image/jpeg;base64,"));
    assert.ok(calls[0].includes("fastly"));
    assert.ok(calls[1].includes("cloudflare"));
    assert.equal(calls.length, 2);
  });

  it("returns null when every candidate fails, throws, or is not an image", async () => {
    let n = 0;
    const fakeFetch = async () => {
      n += 1;
      if (n === 1) throw new Error("timeout");
      if (n === 2) return new Response("<html>", { headers: { "content-type": "text/html" } });
      return new Response("", { status: 500 });
    };
    assert.equal(await fetchArtAsDataUri(steamArtCandidates(10), fakeFetch), null);
  });

  it("rejects a response that redirected off Steam's CDNs", async () => {
    const fakeFetch = async () => {
      const res = imageResponse();
      Object.defineProperty(res, "url", { value: "https://169.254.169.254/latest" });
      return res;
    };
    assert.equal(await fetchArtAsDataUri(steamArtCandidates(10), fakeFetch), null);
  });

  it("stops trying mirrors once the shared deadline has passed", async () => {
    let called = false;
    const fakeFetch = async () => {
      called = true;
      return imageResponse();
    };
    const uri = await fetchArtAsDataUri(steamArtCandidates(10), fakeFetch, 4000, Date.now() - 1);
    assert.equal(uri, null);
    assert.equal(called, false);
  });

  it("skips non-Steam hosts without fetching them", async () => {
    let called = false;
    const fakeFetch = async () => {
      called = true;
      return imageResponse();
    };
    assert.equal(await fetchArtAsDataUri(["https://example.com/a.png"], fakeFetch), null);
    assert.equal(called, false);
  });
});

describe("fetchArtMap", () => {
  it("fetches each appid once and maps failures to null", async () => {
    const seen = new Map<string, number>();
    const fakeFetch = async (url: string) => {
      seen.set(url, (seen.get(url) ?? 0) + 1);
      if (url.includes("/apps/2/")) return new Response("", { status: 404 });
      return imageResponse();
    };
    const map = await fetchArtMap(
      [{ appid: 1 }, { appid: 2 }, { appid: 1 }],
      fakeFetch
    );
    assert.equal(map.size, 2);
    assert.ok(map.get(1));
    assert.equal(map.get(2), null);
    for (const count of seen.values()) assert.equal(count, 1);
  });
});
