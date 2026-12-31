import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const {
  STEAM_SESSION_COOKIE,
  DISCORD_OAUTH_STATE_COOKIE,
  signSteamSession,
  verifySteamSession,
  signDiscordLinkToken,
  verifyDiscordLinkToken,
  sanitizeReturnTo,
  signDiscordOAuthState,
  verifyDiscordOAuthState,
  buildDiscordAuthorizeUrl,
  buildSteamOpenIdUrl,
  extractSteamIdFromClaimedId,
  verifySteamOpenIdCallback,
  getPublicOrigin,
} = (await import(`./steam-auth${".ts"}`)) as typeof import("./steam-auth");

const SAMPLE_USER = {
  steamId64: "76561198012345678",
  personaName: "TeezPlayer",
  avatarUrl: "https://avatars.steamstatic.com/sample_full.jpg",
  profileUrl: "https://steamcommunity.com/profiles/76561198012345678/",
};

describe("steam session signing & verification", () => {
  it("exports the expected session cookie name", () => {
    assert.equal(STEAM_SESSION_COOKIE, "sft_steam_session");
  });

  it("round-trips a valid signed session token", () => {
    const secret = "test-secret-123";
    const token = signSteamSession(SAMPLE_USER, secret);
    const verified = verifySteamSession(token, secret);

    assert.deepEqual(verified, SAMPLE_USER);
  });

  it("rejects a tampered token payload or signature", () => {
    const secret = "test-secret-123";
    const token = signSteamSession(SAMPLE_USER, secret);
    const [payloadB64, sigB64] = token.split(".");

    const tamperedPayload = Buffer.from(
      JSON.stringify({
        ...SAMPLE_USER,
        steamId64: "76561198099999999",
        v: 2,
        exp: Date.now() + 60_000,
      }),
      "utf8"
    ).toString("base64url");

    assert.equal(
      verifySteamSession(`${tamperedPayload}.${sigB64}`, secret),
      null
    );

    const flippedSig =
      (sigB64[0] === "a" ? "b" : "a") + sigB64.slice(1);
    assert.equal(verifySteamSession(`${payloadB64}.${flippedSig}`, secret), null);
    assert.equal(verifySteamSession("not-a-valid-token", secret), null);
    assert.equal(verifySteamSession(undefined, secret), null);
  });

  it("rejects a token signed with a different secret", () => {
    const token = signSteamSession(SAMPLE_USER, "secret-A");
    assert.equal(verifySteamSession(token, "secret-B"), null);
  });

  it("rejects an expired token", () => {
    const secret = "test-secret-expired";
    const expiredPayload = Buffer.from(
      JSON.stringify({
        ...SAMPLE_USER,
        v: 2,
        exp: Date.now() - 1000,
      }),
      "utf8"
    ).toString("base64url");
    const sig = crypto
      .createHmac("sha256", secret)
      .update(expiredPayload)
      .digest("base64url");

    assert.equal(verifySteamSession(`${expiredPayload}.${sig}`, secret), null);
  });
});

describe("extractSteamIdFromClaimedId", () => {
  it("extracts 17-digit SteamID64 from valid Steam OpenID claimed_id URLs", () => {
    assert.equal(
      extractSteamIdFromClaimedId(
        "https://steamcommunity.com/openid/id/76561198012345678"
      ),
      "76561198012345678"
    );
    assert.equal(
      extractSteamIdFromClaimedId(
        "http://steamcommunity.com/openid/id/76561198012345678/"
      ),
      "76561198012345678"
    );
  });

  it("rejects invalid or spoofed claimed_id values", () => {
    assert.equal(extractSteamIdFromClaimedId(null), null);
    assert.equal(extractSteamIdFromClaimedId(""), null);
    assert.equal(
      extractSteamIdFromClaimedId(
        "https://evil.example/openid/id/76561198012345678"
      ),
      null
    );
    assert.equal(
      extractSteamIdFromClaimedId(
        "https://steamcommunity.com/openid/id/12345"
      ),
      null
    );
    assert.equal(
      extractSteamIdFromClaimedId(
        "https://steamcommunity.com/openid/id/76561198012345678/extra"
      ),
      null
    );
  });
});

describe("buildSteamOpenIdUrl", () => {
  it("builds a compliant Steam OpenID 2.0 checkid_setup redirect URL", () => {
    const rawUrl = buildSteamOpenIdUrl("https://steamfam.belteez.studio/");
    const parsed = new URL(rawUrl);

    assert.equal(parsed.origin + parsed.pathname, "https://steamcommunity.com/openid/login");
    assert.equal(
      parsed.searchParams.get("openid.ns"),
      "http://specs.openid.net/auth/2.0"
    );
    assert.equal(parsed.searchParams.get("openid.mode"), "checkid_setup");
    assert.equal(
      parsed.searchParams.get("openid.return_to"),
      "https://steamfam.belteez.studio/api/auth/steam/callback"
    );
    assert.equal(
      parsed.searchParams.get("openid.realm"),
      "https://steamfam.belteez.studio"
    );
    assert.equal(
      parsed.searchParams.get("openid.identity"),
      "http://specs.openid.net/auth/2.0/identifier_select"
    );
    assert.equal(
      parsed.searchParams.get("openid.claimed_id"),
      "http://specs.openid.net/auth/2.0/identifier_select"
    );
  });
});

describe("sessions from before links were confirmed", () => {
  const signed = (extra: Record<string, unknown>) => {
    const payload = Buffer.from(
      JSON.stringify({ ...SAMPLE_USER, exp: Date.now() + 60_000, ...extra })
    ).toString("base64url");
    const sig = crypto.createHmac("sha256", "s").update(payload).digest("base64url");
    return `${payload}.${sig}`;
  };

  it("no longer count, so everyone signs in with Steam once more", () => {
    assert.equal(verifySteamSession(signed({}), "s"), null);
    assert.equal(verifySteamSession(signed({ v: 1 }), "s"), null);
    assert.equal(verifySteamSession(signed({ v: 2 }), "s")?.steamId64, SAMPLE_USER.steamId64);
  });
});

describe("verifySteamOpenIdCallback", () => {
  const ORIGIN = "https://steamft.com";
  const MINE = "https://steamcommunity.com/openid/id/76561198012345678";
  const SOMEONE_ELSE = "https://steamcommunity.com/openid/id/76561198000000001";

  /** The shape of a real answer from Steam. */
  const answer = (changes: Record<string, string> = {}) =>
    new URLSearchParams({
      "openid.ns": "http://specs.openid.net/auth/2.0",
      "openid.mode": "id_res",
      "openid.op_endpoint": "https://steamcommunity.com/openid/login",
      "openid.claimed_id": MINE,
      "openid.identity": MINE,
      "openid.return_to": `${ORIGIN}/api/auth/steam/callback`,
      "openid.response_nonce": "2027-01-01T00:00:00Zabc",
      "openid.assoc_handle": "1234567890",
      "openid.signed":
        "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
      "openid.sig": "abc123",
      ...changes,
    });

  /** Runs the check with a Steam that always gives the same verdict. */
  async function check(params: URLSearchParams, valid = true, origin = ORIGIN) {
    const originalFetch = globalThis.fetch;
    const sent: URLSearchParams[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(new URLSearchParams(String(init?.body ?? "")));
      return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${valid}\n`, {
        status: 200,
      });
    }) as typeof fetch;
    try {
      return { steamId: await verifySteamOpenIdCallback(params, origin), sent };
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  it("asks Steam and returns the SteamID64 when Steam says it is valid", async () => {
    const { steamId, sent } = await check(answer());
    assert.equal(steamId, "76561198012345678");
    assert.equal(sent[0].get("openid.mode"), "check_authentication");
    assert.equal(sent[0].get("openid.claimed_id"), MINE);
    assert.equal(sent[0].get("openid.sig"), "abc123");
  });

  it("returns null when Steam says it is not valid", async () => {
    assert.equal((await check(answer(), false)).steamId, null);
  });

  it("keeps working with a page to return to and a Discord link", async () => {
    const params = answer({
      "openid.return_to": `${ORIGIN}/api/auth/steam/callback?discord_link=a.b&returnTo=%2Fbuy`,
    });
    params.set("returnTo", "/buy");
    params.set("discord_link", "a.b");
    assert.equal((await check(params)).steamId, "76561198012345678");
  });

  it("refuses a second account next to the real one, in either order", async () => {
    const after = answer();
    after.append("openid.claimed_id", SOMEONE_ELSE);
    const before = new URLSearchParams([["openid.claimed_id", SOMEONE_ELSE], ...answer()]);
    for (const params of [after, before]) {
      const { steamId, sent } = await check(params);
      assert.equal(steamId, null);
      assert.equal(sent.length, 0);
    }
  });

  it("refuses an answer Steam made for another site or another page", async () => {
    for (const returnTo of [
      "https://other.example/api/auth/steam/callback",
      "https://steamft.com.other.example/api/auth/steam/callback",
      "https://steamft.com@other.example/api/auth/steam/callback",
      "http://steamft.com/api/auth/steam/callback",
      `${ORIGIN}/somewhere`,
      "nonsense",
    ]) {
      assert.equal((await check(answer({ "openid.return_to": returnTo }))).steamId, null, returnTo);
    }
  });

  it("refuses an answer with fields missing, changed or not signed", async () => {
    for (const field of ["openid.sig", "openid.return_to", "openid.identity"]) {
      const params = answer();
      params.delete(field);
      assert.equal((await check(params)).steamId, null, field);
    }
    const wrong: Array<Record<string, string>> = [
      { "openid.identity": SOMEONE_ELSE },
      { "openid.mode": "cancel" },
      { "openid.op_endpoint": "https://other.example/openid/login" },
      { "openid.signed": "signed,op_endpoint,return_to" },
    ];
    for (const changes of wrong) {
      assert.equal((await check(answer(changes))).steamId, null, JSON.stringify(changes));
    }
  });
});

describe("getPublicOrigin", () => {
  it("uses x-forwarded-proto and x-forwarded-host when present", () => {
    const req = new Request("http://127.0.0.1:3000/api/auth/steam", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "steamfam.vercel.app",
      },
    });
    assert.equal(getPublicOrigin(req), "https://steamfam.vercel.app");
  });

  it("falls back to request URL origin when proxy headers are absent", () => {
    const req = new Request("http://localhost:3000/api/auth/steam");
    assert.equal(getPublicOrigin(req), "http://localhost:3000");
  });
});

describe("discord link token signing & verification", () => {
  it("round-trips a valid Discord link token with or without username", () => {
    const secret = "discord-link-secret";
    const token = signDiscordLinkToken("123456789012345678", secret);
    assert.deepEqual(verifyDiscordLinkToken(token, secret), {
      discordUserId: "123456789012345678",
      discordUsername: null,
    });

    const tokenWithUser = signDiscordLinkToken("123456789012345678", {
      secret,
      discordUsername: "  supermario  ",
    });
    assert.deepEqual(verifyDiscordLinkToken(tokenWithUser, secret), {
      discordUserId: "123456789012345678",
      discordUsername: "supermario",
    });
  });

  it("rejects tampered, wrong-secret, or expired Discord link tokens", () => {
    const secret = "discord-link-secret";
    const token = signDiscordLinkToken("123456789012345678", secret);
    assert.equal(verifyDiscordLinkToken(token, "other-secret"), null);
    assert.equal(verifyDiscordLinkToken(`${token}x`, secret), null);

    const expiredPayload = Buffer.from(
      JSON.stringify({ discordUserId: "123456789012345678", exp: Date.now() - 1000 }),
      "utf8"
    ).toString("base64url");
    const sig = crypto
      .createHmac("sha256", secret)
      .update(expiredPayload)
      .digest("base64url");
    assert.equal(verifyDiscordLinkToken(`${expiredPayload}.${sig}`, secret), null);
  });

  it("supports custom returnToPath in buildSteamOpenIdUrl", () => {
    const url = new URL(
      buildSteamOpenIdUrl(
        "https://steamfam.example",
        "/api/auth/steam/callback?discord_link=abc"
      )
    );
    assert.equal(
      url.searchParams.get("openid.return_to"),
      "https://steamfam.example/api/auth/steam/callback?discord_link=abc"
    );
  });
});

describe("discord web OAuth2 CSRF state & returnTo sanitization", () => {
  it("exports expected OAuth state cookie name", () => {
    assert.equal(DISCORD_OAUTH_STATE_COOKIE, "sft_discord_oauth_state");
  });

  it("sanitizes returnTo paths against open redirects", () => {
    assert.equal(sanitizeReturnTo("/wrapped"), "/wrapped");
    assert.equal(sanitizeReturnTo("/wrapped?mode=family"), "/wrapped?mode=family");
    assert.equal(sanitizeReturnTo(null), "/");
    assert.equal(sanitizeReturnTo(""), "/");
    assert.equal(sanitizeReturnTo("https://evil.example"), "/");
    assert.equal(sanitizeReturnTo("//evil.example"), "/");
    assert.equal(sanitizeReturnTo("/\\evil.example"), "/");
    assert.equal(sanitizeReturnTo("/ok\r\nSet-Cookie: bad=1"), "/");
  });

  it("round-trips signed OAuth state and enforces exact cookie == query match", () => {
    const secret = "oauth-state-secret";
    const stateA = signDiscordOAuthState("/wrapped", secret);
    const stateB = signDiscordOAuthState("/wrapped", secret);

    assert.notEqual(stateA, stateB); // unique random nonce per request
    assert.deepEqual(verifyDiscordOAuthState(stateA, stateA, secret), {
      returnTo: "/wrapped",
    });

    // Mismatched cookie vs query state (CSRF attempt) must fail even if both are validly signed
    assert.equal(verifyDiscordOAuthState(stateA, stateB, secret), null);
    assert.equal(verifyDiscordOAuthState(stateA, stateA, "wrong-secret"), null);
    assert.equal(verifyDiscordOAuthState(null, stateA, secret), null);
  });

  it("builds a valid Discord OAuth2 identify authorize URL", () => {
    const raw = buildDiscordAuthorizeUrl({
      clientId: "1575252351776989296",
      redirectUri: "https://steamft.com/api/auth/discord/callback",
      state: "signed.state",
    });
    const parsed = new URL(raw);
    assert.equal(
      parsed.origin + parsed.pathname,
      "https://discord.com/api/oauth2/authorize"
    );
    assert.equal(parsed.searchParams.get("client_id"), "1575252351776989296");
    assert.equal(
      parsed.searchParams.get("redirect_uri"),
      "https://steamft.com/api/auth/discord/callback"
    );
    assert.equal(parsed.searchParams.get("response_type"), "code");
    assert.equal(parsed.searchParams.get("scope"), "identify guilds.members.read");
    assert.equal(parsed.searchParams.get("state"), "signed.state");
  });
});
