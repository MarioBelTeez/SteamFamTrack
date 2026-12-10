import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import type { SteamFamDb } from "@/lib/family-access";
import { splitByConfirmation } from "@/lib/family-confirmation";
import {
  getConfirmedSteamIds,
  getOrCreateInviteToken,
} from "@/lib/family-confirmation-store";
import { normalizeCountry, parseOpenSeats, type LfgVisibility } from "@/lib/lfg";
import {
  getLfgContext,
  lfgError,
  lfgJson,
  readJsonBody,
  todayIso,
  NO_STORE,
} from "@/lib/lfg-api";
import { fetchLfgSteamSnapshot, type LfgSteamSnapshot } from "@/lib/lfg-steam";
import {
  deleteProfile,
  getDiscordLinkWithMembership,
  getFamilyListing,
  isConfirmedFamilyMember,
  upsertFamilyListing,
} from "@/lib/lfg-store";

interface OwnedFamily {
  id: string;
  name: string;
  ownerSteamId64: string;
  members: Array<{ steamId64: string | null; name: string }>;
}

async function loadOwnedFamily(
  db: SteamFamDb,
  ownerSteamId64: string
): Promise<OwnedFamily | null> {
  const { data: family, error } = await db
    .from("families")
    .select("id, name")
    .eq("owner_steam_id64", ownerSteamId64)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!family) return null;

  const { data: rows, error: memErr } = await db
    .from("family_members")
    .select("steam_id64, display_name, persona_name, position")
    .eq("family_id", family.id)
    .eq("is_waitlist", false)
    .order("position", { ascending: true });
  if (memErr) throw new Error(memErr.message);

  return {
    id: String(family.id),
    name: String(family.name),
    ownerSteamId64,
    members: (rows ?? []).map((r) => ({
      steamId64: typeof r.steam_id64 === "string" ? r.steam_id64 : null,
      name: String(r.persona_name || r.display_name || r.steam_id64 || "Member"),
    })),
  };
}

const PRIVATE_VISIBILITY: LfgVisibility = {
  profile: false,
  gameDetails: false,
  wishlist: false,
  allPublic: false,
};

async function snapshotMembers(
  family: OwnedFamily,
  apiKey: string
): Promise<Array<{ steamId64: string | null; name: string; snapshot: LfgSteamSnapshot | null }>> {
  return Promise.all(
    family.members.map(async (m) => ({
      ...m,
      // A member without a resolved Steam ID can't be checked, so it counts as not public.
      snapshot: m.steamId64 ? await fetchLfgSteamSnapshot(m.steamId64, apiKey) : null,
    }))
  );
}

/** Each listing check costs up to 18 Steam calls (6 members x 3), so cap it per account. */
function familyListingLimited(steamId64: string): NextResponse | null {
  if (checkRateLimit(`lfg-family:${steamId64}`, 6, 60_000).allowed) return null;
  return lfgError(429, "rate_limited", "Too many checks. Wait a minute and try again.");
}

async function resolveOwner(
  db: SteamFamDb,
  steamId64: string
): Promise<OwnedFamily | NextResponse> {
  const family = await loadOwnedFamily(db, steamId64);
  if (family) return family;
  if (await isConfirmedFamilyMember(db, steamId64)) {
    return lfgError(403, "not_owner", "Only the family owner can list open seats.");
  }
  return lfgError(404, "no_family", "Create a family first.");
}

export async function GET(req: NextRequest) {
  const ctx = getLfgContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const { user, db, apiKey } = ctx;
  if (!user) return lfgError(401, "not_signed_in", "Sign in with Steam first.");
  const limited = familyListingLimited(user.steamId64);
  if (limited) return limited;

  try {
    const family = await resolveOwner(db, user.steamId64);
    if (family instanceof NextResponse) return family;
    const [members, listing, link, confirmedSteamIds, inviteToken] = await Promise.all([
      snapshotMembers(family, apiKey),
      getFamilyListing(db, family.id),
      getDiscordLinkWithMembership(db, user.steamId64),
      getConfirmedSteamIds(db, family.id),
      getOrCreateInviteToken(db, family.id),
    ]);
    const { pending } = splitByConfirmation({
      ownerSteamId64: family.ownerSteamId64,
      members: family.members,
      confirmedSteamIds,
    });
    // snapshotMembers keeps family.members order, so index i maps back to the roster entry.
    const pendingSet = new Set(pending);
    return lfgJson({
      family: { id: family.id, name: family.name, activeMembers: family.members.length },
      members: members.map((m, i) => ({
        steamId64: m.steamId64,
        name: m.name,
        visibility: m.snapshot?.visibility ?? PRIVATE_VISIBILITY,
        confirmed: !pendingSet.has(family.members[i]),
      })),
      listing,
      invite: { token: inviteToken },
      discord: {
        linked: Boolean(link),
        username: link?.discordUsername ?? null,
        belteezMember: link?.belteezMember ?? null,
      },
    });
  } catch (err) {
    console.error("LFG family listing load failed:", err);
    return lfgError(502, "steam_unavailable", "Couldn't check your members on Steam. Try again.");
  }
}

export async function POST(req: NextRequest) {
  const ctx = getLfgContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const { user, db, apiKey } = ctx;
  if (!user) return lfgError(401, "not_signed_in", "Sign in with Steam first.");

  const body = (await readJsonBody(req)) as { country?: unknown; openSeats?: unknown } | null;
  if (!body || typeof body !== "object") {
    return lfgError(400, "invalid_input", "Invalid request payload.");
  }
  const limited = familyListingLimited(user.steamId64);
  if (limited) return limited;

  try {
    const family = await resolveOwner(db, user.steamId64);
    if (family instanceof NextResponse) return family;

    const country = normalizeCountry(body.country);
    if (!country) {
      return lfgError(400, "invalid_input", "Pick the country your family's Steam store is set to.");
    }
    const seats = parseOpenSeats(body.openSeats, {
      activeMembers: family.members.length,
      today: todayIso(),
    });
    if ("error" in seats) return lfgError(400, "invalid_seats", seats.error);

    const link = await getDiscordLinkWithMembership(db, user.steamId64);
    if (!link) return lfgError(412, "discord_not_linked", "Link your Discord account first.");
    if (link.belteezMember !== true) {
      return lfgError(412, "not_in_guild", "Join the BelTeez Studio Discord server first.");
    }

    const { pending } = splitByConfirmation({
      ownerSteamId64: family.ownerSteamId64,
      members: family.members,
      confirmedSteamIds: await getConfirmedSteamIds(db, family.id),
    });
    if (pending.length > 0) {
      return lfgError(
        412,
        "members_not_confirmed",
        "Every member must confirm they're in this family before you can list open seats.",
        { pendingMembers: pending.map((m) => m.name) }
      );
    }

    const members = await snapshotMembers(family, apiKey);
    const privateMembers = members
      .filter((m) => !m.snapshot?.visibility.allPublic)
      .map((m) => m.name);
    if (privateMembers.length > 0) {
      return lfgError(
        412,
        "members_not_public",
        "Every member's Steam profile must be fully public to list open seats.",
        { privateMembers }
      );
    }

    const owned = new Set<number>();
    const wishlist = new Set<number>();
    for (const m of members) {
      m.snapshot?.ownedAppids.forEach((id) => owned.add(id));
      m.snapshot?.wishlistAppids.forEach((id) => wishlist.add(id));
    }

    const listing = await upsertFamilyListing(db, {
      familyId: family.id,
      discordUserId: link.discordUserId,
      country,
      openSeats: seats.seats,
      ownedAppids: [...owned],
      wishlistAppids: [...wishlist],
    });
    return lfgJson({ listing }, 201);
  } catch (err) {
    console.error("LFG family listing save failed:", err);
    return lfgError(500, "server_error", "Couldn't save your listing. Try again.");
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = getLfgContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const { user, db } = ctx;
  if (!user) return lfgError(401, "not_signed_in", "Sign in with Steam first.");
  try {
    const family = await loadOwnedFamily(db, user.steamId64);
    if (!family) return lfgError(404, "no_family", "You don't own a family.");
    const listing = await getFamilyListing(db, family.id);
    if (listing) await deleteProfile(db, listing.id);
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  } catch (err) {
    console.error("LFG family listing delete failed:", err);
    return lfgError(500, "server_error", "Couldn't remove your listing.");
  }
}
