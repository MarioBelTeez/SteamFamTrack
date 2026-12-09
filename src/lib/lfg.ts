// Pure LFG ("Looking for a Family") helpers shared by API routes and UI.
// No runtime imports: this module is unit-tested with node --test.

export const BELTEEZ_GUILD_ID = "1330555292806811648";

export const LFG_SEEKING = ["join_family", "start_family", "either"] as const;
export type LfgSeeking = (typeof LFG_SEEKING)[number];

export const MAX_FAMILY_MEMBERS = 6;

// ISO 3166-1 alpha-2 codes.
export const COUNTRY_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
  "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT " +
  "MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG " +
  "UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

const COUNTRY_SET = new Set(COUNTRY_CODES);

export function isCountryCode(v: unknown): v is string {
  return typeof v === "string" && COUNTRY_SET.has(v);
}

let regionNames: Intl.DisplayNames | null = null;

export function countryName(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export function normalizeCountry(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const code = v.trim().toUpperCase();
  return isCountryCode(code) ? code : null;
}

export interface LfgVisibility {
  profile: boolean;
  gameDetails: boolean;
  wishlist: boolean;
  allPublic: boolean;
}

export function evaluateVisibility(input: {
  communityVisibilityState: number | null;
  ownedAppids: number[] | null;
  wishlistAppids: number[] | null;
}): LfgVisibility {
  const profile = input.communityVisibilityState === 3;
  const gameDetails = input.ownedAppids !== null;
  // An empty wishlist is indistinguishable from a private one, and matching needs at least one game.
  const wishlist = input.wishlistAppids !== null && input.wishlistAppids.length >= 1;
  return { profile, gameDetails, wishlist, allPublic: profile && gameDetails && wishlist };
}

export interface OpenSeat {
  unlocksOn: string | null;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDate(value: string): number | null {
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

export function parseOpenSeats(
  raw: unknown,
  opts: { activeMembers: number; today: string }
): { seats: OpenSeat[] } | { error: string } {
  const maxSeats = MAX_FAMILY_MEMBERS - opts.activeMembers;
  if (maxSeats <= 0) {
    return { error: "This family already has 6 members, so it has no open seats." };
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    return { error: "Add at least one open seat." };
  }
  if (raw.length > maxSeats) {
    return {
      error: `With ${opts.activeMembers} members you can list at most ${maxSeats} open seat${maxSeats === 1 ? "" : "s"}.`,
    };
  }

  const todayMs = parseIsoDate(opts.today);
  if (todayMs === null) return { error: "Invalid reference date." };
  const latest = new Date(todayMs);
  latest.setUTCFullYear(latest.getUTCFullYear() + 1);
  const latestMs = latest.getTime() + 24 * 60 * 60 * 1000;

  const seats: OpenSeat[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || !("unlocksOn" in entry)) {
      return { error: "Each seat needs an unlock date or \"free now\"." };
    }
    const value = (entry as { unlocksOn: unknown }).unlocksOn;
    if (value === null) {
      seats.push({ unlocksOn: null });
      continue;
    }
    if (typeof value !== "string") {
      return { error: "Each seat needs an unlock date or \"free now\"." };
    }
    const ms = parseIsoDate(value);
    if (ms === null) return { error: `"${value}" is not a valid date.` };
    if (ms > latestMs) {
      return { error: "A seat can't unlock more than a year from now. Check the date on Steam's family page." };
    }
    seats.push({ unlocksOn: ms <= todayMs ? null : value });
  }
  return { seats };
}

export function parseSoloProfileInput(
  raw: unknown
): { country: string; seeking: LfgSeeking } | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { error: "Invalid request payload." };
  }
  const body = raw as { country?: unknown; seeking?: unknown };
  const country = normalizeCountry(body.country);
  if (!country) return { error: "Pick the country your Steam store is set to." };
  if (
    typeof body.seeking !== "string" ||
    !(LFG_SEEKING as readonly string[]).includes(body.seeking)
  ) {
    return { error: "Choose what you're looking for." };
  }
  return { country, seeking: body.seeking as LfgSeeking };
}

/** True when the seat editor has at least one seat and every seat is "free now" or has a date. */
export function seatsComplete(seats: Array<{ unlocksOn: string | null }>): boolean {
  return seats.length > 0 && seats.every((s) => s.unlocksOn === null || s.unlocksOn.trim() !== "");
}
