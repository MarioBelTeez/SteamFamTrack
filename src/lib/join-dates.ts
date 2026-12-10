// Join dates are mandatory for every active member: they drive the slot unlock
// date (join date + 1 year). Waitlist members are exempt; callers pass active members only.

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date in YYYY-MM-DD form that is not after `today`. */
export function isValidJoinDate(value: string | null | undefined, today: string): boolean {
  if (typeof value !== "string") return false;
  const v = value.trim();
  const m = ISO_DATE_RE.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== mo - 1 ||
    date.getUTCDate() !== d
  ) {
    return false;
  }
  return v <= today;
}

export function validateJoinDates(
  members: Array<{ name: string; joinDate?: string | null }>,
  today: string
): { ok: true } | { ok: false; error: string; names: string[] } {
  const names = members
    .filter((m) => !isValidJoinDate(m.joinDate, today))
    .map((m) => m.name);
  if (names.length === 0) return { ok: true };
  return {
    ok: false,
    error: `Add a join date for every member: ${names.join(", ")}. You can find them in Steam under Family Management.`,
    names,
  };
}

/**
 * Latest join date the server accepts: the UTC date plus one day, so someone
 * ahead of UTC can still enter their local "today".
 */
export function latestAllowedJoinDate(now: Date = new Date()): string {
  return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
