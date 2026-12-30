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

/** Splits pasted text into profile links, in order and without repeats. */
export function parseProfiles(raw: string): string[] {
  const seen = new Set<string>();
  return raw.split(/[\s,;]+/).filter((part) => {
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
