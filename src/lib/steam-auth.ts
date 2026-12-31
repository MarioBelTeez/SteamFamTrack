import crypto from "node:crypto";

export const STEAM_SESSION_COOKIE = "sft_steam_session";
export const DISCORD_OAUTH_STATE_COOKIE = "sft_discord_oauth_state";
export const DEFAULT_DISCORD_CLIENT_ID = "1575252351776989296";
export const STEAM_SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const STEAM_SESSION_TTL_MS = STEAM_SESSION_TTL_SECONDS * 1000;
export const DISCORD_LINK_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const DISCORD_OAUTH_STATE_TTL_SECONDS = 10 * 60; // 10 minutes

const STEAM_OPENID_ENDPOINT = "https://steamcommunity.com/openid/login";
const OPENID_NS = "http://specs.openid.net/auth/2.0";
/** What Steam answers with. Nothing else is passed on, so Steam checks exactly what we read. */
const OPENID_ANSWER_FIELDS = [
  "openid.ns",
  "openid.mode",
  "openid.op_endpoint",
  "openid.claimed_id",
  "openid.identity",
  "openid.return_to",
  "openid.response_nonce",
  "openid.assoc_handle",
  "openid.signed",
  "openid.sig",
];
const STEAM_CALLBACK_PATH = "/api/auth/steam/callback";
const OPENID_IDENTIFIER_SELECT =
  "http://specs.openid.net/auth/2.0/identifier_select";
const CLAIMED_ID_REGEX =
  /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})\/?$/;

export interface SteamSessionUser {
  steamId64: string;
  personaName: string;
  avatarUrl: string;
  profileUrl: string;
}

/**
 * Raised when older sessions must stop working. 2: before it, a Discord account could get a session
 * for a Steam account that nobody had signed in to.
 */
const SESSION_VERSION = 2;

interface SignedSessionPayload extends SteamSessionUser {
  v: number;
  exp: number;
}

function getSessionSecret(override?: string): string {
  if (override) return override;
  return (
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.STEAM_API_KEY ||
    "local-dev-fallback"
  );
}

function computeSignature(payloadB64: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");
}

export function signSteamSession(
  user: SteamSessionUser,
  secret?: string
): string {
  const payload: SignedSessionPayload = {
    v: SESSION_VERSION,
    steamId64: user.steamId64,
    personaName: user.personaName,
    avatarUrl: user.avatarUrl,
    profileUrl: user.profileUrl,
    exp: Date.now() + STEAM_SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sigB64 = computeSignature(payloadB64, getSessionSecret(secret));
  return `${payloadB64}.${sigB64}`;
}

export function verifySteamSession(
  token: string | undefined,
  secret?: string
): SteamSessionUser | null {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSigB64 = computeSignature(payloadB64, getSessionSecret(secret));
  const actualBuf = Buffer.from(sigB64, "utf8");
  const expectedBuf = Buffer.from(expectedSigB64, "utf8");

  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const raw = Buffer.from(payloadB64, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as Partial<SignedSessionPayload>;

    if (
      parsed.v !== SESSION_VERSION ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    if (
      typeof parsed.steamId64 !== "string" ||
      !parsed.steamId64 ||
      typeof parsed.personaName !== "string" ||
      typeof parsed.avatarUrl !== "string" ||
      typeof parsed.profileUrl !== "string"
    ) {
      return null;
    }

    return {
      steamId64: parsed.steamId64,
      personaName: parsed.personaName,
      avatarUrl: parsed.avatarUrl,
      profileUrl: parsed.profileUrl,
    };
  } catch {
    return null;
  }
}

export interface DiscordLinkPayload {
  discordUserId: string;
  discordUsername?: string | null;
  exp: number;
}

export interface DiscordAccountLinkInfo {
  discordUserId: string;
  discordUsername: string | null;
  updatedAt?: string | null;
}

export function sanitizeReturnTo(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\r") ||
    trimmed.includes("\n")
  ) {
    return "/";
  }
  return trimmed.slice(0, 512);
}

export function getDiscordOAuthClientId(): string {
  return (
    process.env.DISCORD_CLIENT_ID?.trim() ||
    process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID?.trim() ||
    DEFAULT_DISCORD_CLIENT_ID
  );
}

function getDiscordLinkSecret(override?: string): string {
  if (override) return override;
  return (
    process.env.DISCORD_LINK_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    getSessionSecret()
  );
}

export function signDiscordLinkToken(
  discordUserId: string,
  secretOrOptions?:
    | string
    | { secret?: string; discordUsername?: string | null }
): string {
  const secret =
    typeof secretOrOptions === "string"
      ? secretOrOptions
      : secretOrOptions?.secret;
  const rawUsername =
    typeof secretOrOptions === "object" && secretOrOptions !== null
      ? secretOrOptions.discordUsername
      : undefined;
  const discordUsername =
    typeof rawUsername === "string" && rawUsername.trim()
      ? rawUsername.trim().slice(0, 64)
      : null;

  const payload: DiscordLinkPayload = {
    discordUserId,
    ...(discordUsername ? { discordUsername } : {}),
    exp: Date.now() + DISCORD_LINK_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sigB64 = computeSignature(payloadB64, getDiscordLinkSecret(secret));
  return `${payloadB64}.${sigB64}`;
}

export function verifyDiscordLinkToken(
  token: string | undefined | null,
  secret?: string
): { discordUserId: string; discordUsername: string | null } | null {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSigB64 = computeSignature(
    payloadB64,
    getDiscordLinkSecret(secret)
  );
  const actualBuf = Buffer.from(sigB64, "utf8");
  const expectedBuf = Buffer.from(expectedSigB64, "utf8");

  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const raw = Buffer.from(payloadB64, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as Partial<DiscordLinkPayload>;

    if (
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    if (
      typeof parsed.discordUserId !== "string" ||
      !/^\d{15,25}$/.test(parsed.discordUserId)
    ) {
      return null;
    }

    const discordUsername =
      typeof parsed.discordUsername === "string" &&
      parsed.discordUsername.trim()
        ? parsed.discordUsername.trim().slice(0, 64)
        : null;

    return { discordUserId: parsed.discordUserId, discordUsername };
  } catch {
    return null;
  }
}

interface DiscordOAuthStatePayload {
  nonce: string;
  returnTo: string;
  exp: number;
}

export function signDiscordOAuthState(
  returnTo = "/",
  secret?: string
): string {
  const payload: DiscordOAuthStatePayload = {
    nonce: crypto.randomBytes(16).toString("base64url"),
    returnTo: sanitizeReturnTo(returnTo),
    exp: Date.now() + DISCORD_OAUTH_STATE_TTL_SECONDS * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sigB64 = computeSignature(payloadB64, getSessionSecret(secret));
  return `${payloadB64}.${sigB64}`;
}

export function verifyDiscordOAuthState(
  cookieState: string | undefined | null,
  queryState: string | undefined | null,
  secret?: string
): { returnTo: string } | null {
  if (
    !cookieState ||
    !queryState ||
    typeof cookieState !== "string" ||
    typeof queryState !== "string"
  ) {
    return null;
  }

  const cookieBuf = Buffer.from(cookieState, "utf8");
  const queryBuf = Buffer.from(queryState, "utf8");
  if (
    cookieBuf.length !== queryBuf.length ||
    !crypto.timingSafeEqual(cookieBuf, queryBuf)
  ) {
    return null;
  }

  const parts = queryState.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSigB64 = computeSignature(payloadB64, getSessionSecret(secret));
  const actualBuf = Buffer.from(sigB64, "utf8");
  const expectedBuf = Buffer.from(expectedSigB64, "utf8");
  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const raw = Buffer.from(payloadB64, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as Partial<DiscordOAuthStatePayload>;
    if (
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Date.now() ||
      typeof parsed.nonce !== "string" ||
      !parsed.nonce
    ) {
      return null;
    }
    return { returnTo: sanitizeReturnTo(parsed.returnTo) };
  } catch {
    return null;
  }
}

export function buildDiscordAuthorizeUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: "identify guilds.members.read",
    state: opts.state,
  });
  return `https://discord.com/api/oauth2/authorize?${params.toString()}`;
}

export function buildSteamOpenIdUrl(
  origin: string,
  returnToPath = STEAM_CALLBACK_PATH
): string {
  const normalizedOrigin = origin.replace(/\/+$/, "");
  const normalizedPath = returnToPath.startsWith("/")
    ? returnToPath
    : `/${returnToPath}`;
  const params = new URLSearchParams({
    "openid.ns": OPENID_NS,
    "openid.mode": "checkid_setup",
    "openid.return_to": `${normalizedOrigin}${normalizedPath}`,
    "openid.realm": normalizedOrigin,
    "openid.identity": OPENID_IDENTIFIER_SELECT,
    "openid.claimed_id": OPENID_IDENTIFIER_SELECT,
  });

  return `${STEAM_OPENID_ENDPOINT}?${params.toString()}`;
}

export function extractSteamIdFromClaimedId(
  claimedId: string | null
): string | null {
  if (!claimedId) return null;
  const match = claimedId.trim().match(CLAIMED_ID_REGEX);
  return match ? match[1] : null;
}

/** Whether Steam made this answer for our own sign-in page and not for another site. */
function isOurCallback(returnTo: string, origin: string): boolean {
  try {
    const url = new URL(returnTo);
    return url.origin === new URL(origin).origin && url.pathname === STEAM_CALLBACK_PATH;
  } catch {
    return false;
  }
}

/**
 * The Steam account that signed in, or null. `origin` is our own address: an answer Steam gave
 * another site must not work here.
 */
export async function verifySteamOpenIdCallback(
  searchParams: URLSearchParams,
  origin: string
): Promise<string | null> {
  const verificationParams = new URLSearchParams();
  for (const field of OPENID_ANSWER_FIELDS) {
    // Every field exactly once. With two of them, Steam could check one while we read the other.
    const values = searchParams.getAll(field);
    if (values.length !== 1) return null;
    verificationParams.set(field, values[0]);
  }

  const read = (name: string) => verificationParams.get(`openid.${name}`) ?? "";
  const signed = read("signed").split(",");
  const steamId64 = extractSteamIdFromClaimedId(read("claimed_id"));
  if (
    !steamId64 ||
    read("mode") !== "id_res" ||
    read("op_endpoint") !== STEAM_OPENID_ENDPOINT ||
    read("identity") !== read("claimed_id") ||
    !["claimed_id", "identity", "return_to", "response_nonce"].every((f) => signed.includes(f)) ||
    !isOurCallback(read("return_to"), origin)
  ) {
    return null;
  }

  verificationParams.set("openid.mode", "check_authentication");

  try {
    const res = await fetch(STEAM_OPENID_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: verificationParams.toString(),
      cache: "no-store",
    });

    if (!res.ok) return null;

    const text = await res.text();
    const isValid = text
      .split(/\r?\n/)
      .some((line) => line.trim() === "is_valid:true");

    return isValid ? steamId64 : null;
  } catch {
    return null;
  }
}

export function getPublicOrigin(req: Request): string {
  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedProto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    ?.toLowerCase();

  if (forwardedHost) {
    const proto =
      forwardedProto === "http" || forwardedProto === "https"
        ? forwardedProto
        : "https";
    return `${proto}://${forwardedHost}`.replace(/\/+$/, "");
  }

  return new URL(req.url).origin.replace(/\/+$/, "");
}

export function buildSteamSessionCookieOptions(
  origin: string,
  crossSite = false
) {
  const isHttps = origin.startsWith("https://");
  return {
    httpOnly: true,
    sameSite: (crossSite && isHttps ? "none" : "lax") as "none" | "lax",
    secure: isHttps,
    path: "/",
    maxAge: STEAM_SESSION_TTL_SECONDS,
  };
}

export async function fetchSteamUserProfile(
  steamId64: string
): Promise<SteamSessionUser> {
  const fallback: SteamSessionUser = {
    steamId64,
    personaName: steamId64,
    avatarUrl: "",
    profileUrl: `https://steamcommunity.com/profiles/${steamId64}`,
  };

  const apiKey = process.env.STEAM_API_KEY;
  if (!apiKey) return fallback;

  try {
    const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(
      apiKey
    )}&steamids=${encodeURIComponent(steamId64)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return fallback;

    const data = await res.json();
    const player = data?.response?.players?.[0];
    if (!player) return fallback;

    return {
      steamId64,
      personaName:
        typeof player.personaname === "string" && player.personaname.trim()
          ? player.personaname
          : steamId64,
      avatarUrl:
        typeof player.avatarfull === "string"
          ? player.avatarfull
          : typeof player.avatarmedium === "string"
            ? player.avatarmedium
            : typeof player.avatar === "string"
              ? player.avatar
              : "",
      profileUrl:
        typeof player.profileurl === "string" && player.profileurl.trim()
          ? player.profileurl
          : fallback.profileUrl,
    };
  } catch {
    return fallback;
  }
}
