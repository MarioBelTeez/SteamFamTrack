export const FAMILY_SEATS = 6;

export interface SetupPerson {
  key: string;
  /** What was pasted or picked: a link, a vanity name or a SteamID64. */
  input: string;
  name: string;
  avatarUrl: string;
  steamId64?: string;
  status: "loading" | "public" | "private" | "error";
  games?: number | null;
  message?: string;
}

/** One spelling per profile, so the same link pasted twice counts once. */
export function profileKey(input: string): string {
  const trimmed = input.trim().replace(/[?#].*$/, "").replace(/\/+$/, "");
  const link = trimmed.match(/steamcommunity\.com\/(?:id|profiles)\/([^/]+)/i);
  return (link ? link[1] : trimmed).toLowerCase();
}

const FIRST_STEAM_ID = "76561197960265728";
/** Steam writes account numbers in its short links with these sixteen letters. */
const SHORT_LINK_LETTERS = "bcdfghjkmnpqrtvw";

const steamIdOf = (account: bigint) => String(BigInt(FIRST_STEAM_ID) + account);

/**
 * The profile behind what Steam's own "Add a friend" page hands out: a short link
 * (s.team/p/...) or a friend code. Anything else comes back unchanged.
 */
function fromFriendInvite(part: string): string {
  const short = part.match(/s\.team\/p\/([a-z-]+)/i);
  if (short) {
    const digits = [...short[1].toLowerCase().replace(/-/g, "")].map((c) => SHORT_LINK_LETTERS.indexOf(c));
    if (digits.length > 0 && digits.length <= 8 && !digits.includes(-1)) {
      return steamIdOf(BigInt(`0x${digits.map((d) => d.toString(16)).join("")}`));
    }
  }
  return /^\d{8,10}$/.test(part) ? steamIdOf(BigInt(part)) : part;
}

const isProfileLink = (part: string) => /steamcommunity\.com\/(?:id|profiles)\/[^/]/i.test(part);
const isOtherLink = (part: string) => /[/]|\.(?:com|net|org|gg|tv)\b/i.test(part) && !isProfileLink(part);

/** What to tell someone whose text can't be a profile, or null when it is worth looking up. */
export function problemWithLinks(raw: string): string | null {
  const parts = raw.trim().split(/[\s,;]+/).filter(Boolean).map(fromFriendInvite);
  if (parts.length === 0) return "Paste a Steam profile link first.";
  if (parts.every(isOtherLink)) return "That link isn't a Steam profile. It should start with steamcommunity.com.";
  // Several plain words on one line are someone's display name, which Steam can't look up.
  if (parts.length > 1 && !/[,;\n]/.test(raw.trim()) && parts.every((p) => !isProfileLink(p) && !isOtherLink(p) && !/^\d{17}$/.test(p))) {
    return "That looks like a display name, and many people can share one. Paste the profile link instead.";
  }
  return null;
}

/** Splits pasted text into profile links, in order and without repeats. */
export function parseProfiles(raw: string): string[] {
  const seen = new Set<string>();
  if (problemWithLinks(raw)) return [];
  return raw.split(/[\s,;]+/).map(fromFriendInvite).filter((part) => {
    if (isOtherLink(part)) return false;
    const key = profileKey(part);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Whether a pasted or picked profile already has a row. */
export function hasPerson(people: readonly SetupPerson[], input: string): boolean {
  const key = profileKey(input);
  return people.some((p) => p.steamId64 === key || profileKey(p.input) === key);
}

/**
 * Fills in a looked-up profile. Two different links can lead to the same person, so a
 * row that turns out to be someone already listed is dropped.
 */
export function resolvePerson(
  people: readonly SetupPerson[],
  key: string,
  found: Partial<SetupPerson>
): SetupPerson[] {
  const repeat =
    found.steamId64 !== undefined &&
    people.some((p) => p.key !== key && p.steamId64 === found.steamId64);
  return repeat
    ? people.filter((p) => p.key !== key)
    : people.map((p) => (p.key === key ? { ...p, ...found } : p));
}
