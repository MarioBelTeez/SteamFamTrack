import type { getSteamFamDb } from "./supabase";

type Db = NonNullable<ReturnType<typeof getSteamFamDb>>;

/** Every family link ends in its own four characters, which a rename never changes. */
const CODE = /-[0-9a-f]{4}$/;

export function slugBase(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, 32)
    .replace(/-$/, "");
  return base || "family";
}

/** The link of a family after a rename: the new name, the same code. */
export function renamedSlug(slug: string, name: string): string {
  const code = CODE.exec(slug)?.[0];
  return code ? slugBase(name) + code : slug;
}

/**
 * The family's link today for a link that may be from before a rename. Null when no family has
 * that code, or more than one does. This only finds the family: who may see it is checked after.
 */
export async function currentSlug(db: Db, slug: string): Promise<string | null> {
  const exact = await db.from("families").select("slug").eq("slug", slug).maybeSingle();
  if (exact.error) throw new Error(exact.error.message);
  if (exact.data) return String(exact.data.slug);
  const code = CODE.exec(slug)?.[0];
  if (!code) return null;
  const { data, error } = await db.from("families").select("slug").like("slug", `%${code}`).limit(2);
  if (error) throw new Error(error.message);
  return data?.length === 1 ? String(data[0].slug) : null;
}
