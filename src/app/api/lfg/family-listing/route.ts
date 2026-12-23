import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import type { SteamFamDb } from "@/lib/family-access";
import { splitByConfirmation } from "@/lib/family-confirmation";
import {
  getConfirmedSteamIds,
  getOrCreateInviteToken,
} from "@/lib/family-confirmation-store";
import { createReplacementNotice } from "@/lib/inbox-store";
import { latestAllowedJoinDate, validateJoinDates } from "@/lib/join-dates";
import {
  MAX_FAMILY_MEMBERS,
  normalizeCountry,
  parseOpenSeats,
  type LfgVisibility,
  type OpenSeat,
} from "@/lib/lfg";
import { activeLockedSlots, parseLockedSlots } from "@/lib/locked-slots";
import type { LockedSlot } from "@/lib/types";
import {
  parseReplacementInput,
  replacementSeat,
  membersToNotify,
  suggestWeakest,
} from "@/lib/lfg-replace";
import {
  getLfgContext,
  lfgError,
  lfgJson,
  readJsonBody,
  todayIso,
  NO_STORE,
} from "@/lib/lfg-api";
import { familyLibrary, libraryContributors } from "@/lib/lfg-match";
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
  members: Array<{ steamId64: string | null; name: string; joinDate: string | null }>;
  lockedSlots: LockedSlot[];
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

  const [{ data: rows, error: memErr }, lockedRes] = await Promise.all([
    db
      .from("family_members")
      .select("steam_id64, display_name, persona_name, position, join_date")
      .eq("family_id", family.id)
      .eq("is_waitlist", false)
      .order("position", { ascending: true }),
    db
      .from("family_locked_slots")
      .select("id, former_name, former_steam_id64, joined_at, unlocks_at")
      .eq("family_id", family.id),
  ]);
  if (memErr) throw new Error(memErr.message);

  const lockedSlots = lockedRes.error
    ? []
    : parseLockedSlots(
        (lockedRes.data ?? []).map((r) => ({
          id: r.id,
          formerName: r.former_name,
          formerSteamId64: r.former_steam_id64 ?? undefined,
          joinDate: r.joined_at,
          unlocksAt: r.unlocks_at,
        }))
      );

  return {
    id: String(family.id),
    name: String(family.name),
    ownerSteamId64,
    members: (rows ?? []).map((r) => ({
      steamId64: typeof r.steam_id64 === "string" ? r.steam_id64 : null,
      name: String(r.persona_name || r.display_name || r.steam_id64 || "Member"),
      joinDate: typeof r.join_date === "string" && r.join_date.trim() ? r.join_date.trim() : null,
    })),
    lockedSlots,
  };
}

const PRIVATE_VISIBILITY: LfgVisibility = {
  profile: false,
  gameDetails: false,
  wishlist: false,
  allPublic: false,
};

/** Latest monthly snapshot's per-member breakdown, for the "lowest contribution" suggestion. Best effort. */
async function latestBreakdown(
  db: SteamFamDb,
  familyId: string
): Promise<Array<{ steamId64?: string | null; sharePercent?: number | null }>> {
  const { data, error } = await db
    .from("monthly_snapshots")
    .select("member_breakdown")
    .eq("family_id", familyId)
    .order("snapshot_month", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data || !Array.isArray(data.member_breakdown)) return [];
  return data.member_breakdown as Array<{ steamId64?: string | null; sharePercent?: number | null }>;
}

/**
 * Steam data for the owner and confirmed members only. Unconfirmed members are never
 * fetched: they keep their seat, but their games don't count until they confirm.
 */
async function snapshotContributors(
  family: OwnedFamily,
  confirmedSteamIds: string[],
  apiKey: string
): Promise<Map<string, LfgSteamSnapshot>> {
  const ids = libraryContributors({
    ownerSteamId64: family.ownerSteamId64,
    activeMemberSteamIds: family.members.map((m) => m.steamId64),
    confirmedSteamIds: new Set(confirmedSteamIds),
  });
  const snaps = await Promise.all(ids.map((id) => fetchLfgSteamSnapshot(id, apiKey)));
  return new Map(ids.map((id, i) => [id, snaps[i]]));
}

function libraryOf(family: OwnedFamily, snaps: Map<string, LfgSteamSnapshot>) {
  return familyLibrary(
    family.ownerSteamId64,
    [...snaps].map(([steamId64, s]) => ({ ...s, steamId64 }))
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
    const confirmedSteamIds = await getConfirmedSteamIds(db, family.id);
    const [snaps, listing, link, inviteToken, breakdown] = await Promise.all([
      snapshotContributors(family, confirmedSteamIds, apiKey),
      getFamilyListing(db, family.id),
      getDiscordLinkWithMembership(db, user.steamId64),
      getOrCreateInviteToken(db, family.id),
      latestBreakdown(db, family.id),
    ]);
    const { pending } = splitByConfirmation({
      ownerSteamId64: family.ownerSteamId64,
      members: family.members,
      confirmedSteamIds,
    });
    const pendingSet = new Set(pending);
    const library = libraryOf(family, snaps);
    const sharing = new Set(library.sharingSteamIds);
    const lockedSeatCount = activeLockedSlots(family.lockedSlots).length;
    return lfgJson({
      family: {
        id: family.id,
        name: family.name,
        activeMembers: family.members.length + lockedSeatCount,
        lockedSeats: lockedSeatCount,
      },
      members: family.members.map((m) => {
        const snap = m.steamId64 ? snaps.get(m.steamId64) : undefined;
        return {
          steamId64: m.steamId64,
          name: m.name,
          isOwner: m.steamId64 === family.ownerSteamId64,
          // null: not checked, because the member hasn't confirmed yet.
          visibility: snap?.visibility ?? null,
          sharing: m.steamId64 !== null && sharing.has(m.steamId64),
          confirmed: !pendingSet.has(m),
          joinDate: m.joinDate,
        };
      }),
      ownerVisibility: snaps.get(family.ownerSteamId64)?.visibility ?? PRIVATE_VISIBILITY,
      // Owner-only response: the member with the lowest contribution share, if known.
      suggestedReplaceSteamId64: suggestWeakest(
        breakdown,
        family.members.map((m) => m.steamId64).filter((id): id is string => Boolean(id))
      ),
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

  const body = (await readJsonBody(req)) as {
    country?: unknown;
    openSeats?: unknown;
    mode?: unknown;
  } | null;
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
    // Listing on LFG is where join dates become required (saving a family leaves them optional).
    const dateCheck = validateJoinDates(
      family.members.map((m) => ({ name: m.name, joinDate: m.joinDate })),
      latestAllowedJoinDate()
    );
    if (!dateCheck.ok) {
      return lfgError(412, "join_dates_missing", dateCheck.error, { missing: dateCheck.names });
    }

    let seats: OpenSeat[];
    let replaceMemberSteamIds: string[] = [];
    let notifyMember = false;
    if (body.mode === "replace_member") {
      const replacement = parseReplacementInput(body, { activeMembers: family.members });
      if ("error" in replacement) return lfgError(400, "invalid_replacement", replacement.error);
      const chosen = replacement.replaceSteamIds.map((id) => family.members.find((m) => m.steamId64 === id));
      const undated = chosen.filter((m) => !m?.joinDate);
      if (undated.length > 0) {
        return lfgError(412, "join_dates_missing", "Add a join date for each member you want to replace.", {
          missing: undated.flatMap((m) => (m ? [m.name] : [])),
        });
      }
      const today = todayIso();
      // One seat per replaced member, earliest unlock first ("free now" sorts before any date).
      seats = chosen
        .map((m) => replacementSeat(m!.joinDate as string, today))
        .sort((a, b) => (a.unlocksOn ?? "").localeCompare(b.unlocksOn ?? ""));
      replaceMemberSteamIds = replacement.replaceSteamIds;
      notifyMember = replacement.notify;
    } else {
      const lockedSeatCount = activeLockedSlots(family.lockedSlots).length;
      const occupiedSeats = family.members.length + lockedSeatCount;
      if (occupiedSeats >= MAX_FAMILY_MEMBERS) {
        return lfgError(
          400,
          "family_full",
          lockedSeatCount > 0
            ? `Your family has ${family.members.length} members and ${lockedSeatCount} locked cooldown ${lockedSeatCount === 1 ? "seat" : "seats"} (6/6 occupied). List it to replace a member instead.`
            : "Your family has 6 members, so it has no open seats. List it to replace a member instead."
        );
      }
      const parsed = parseOpenSeats(body.openSeats, {
        activeMembers: occupiedSeats,
        today: todayIso(),
      });
      if ("error" in parsed) return lfgError(400, "invalid_seats", parsed.error);
      seats = parsed.seats;
    }

    const link = await getDiscordLinkWithMembership(db, user.steamId64);
    if (!link) return lfgError(412, "discord_not_linked", "Link your Discord account first.");
    if (link.belteezMember !== true) {
      return lfgError(412, "not_in_guild", "Join the BelTeez Studio Discord server first.");
    }

    const snaps = await snapshotContributors(
      family,
      await getConfirmedSteamIds(db, family.id),
      apiKey
    );
    const library = libraryOf(family, snaps);
    if (!library.ownerPublic) {
      return lfgError(
        412,
        "owner_not_public",
        "Your Steam profile, game details and wishlist must be public to list open seats."
      );
    }

    // Who the listing named before this save, so re-saving never re-notifies the same member.
    const previousTargetIds = (await getFamilyListing(db, family.id))?.replaceMemberSteamIds ?? [];

    const listing = await upsertFamilyListing(db, {
      familyId: family.id,
      discordUserId: link.discordUserId,
      country,
      openSeats: seats,
      replaceMemberSteamIds,
      ownedAppids: library.ownedAppids,
      wishlistAppids: library.wishlistAppids,
    });
    // The owner chose to tell the members being replaced. Best effort: never fails the save.
    for (const memberId of membersToNotify({
      optedIn: notifyMember,
      targetIds: replaceMemberSteamIds,
      previousTargetIds,
      ownerId: user.steamId64,
    })) {
      try {
        await createReplacementNotice(db, family.id, memberId);
      } catch (noticeErr) {
        console.error(
          "[lfg family-listing] replacement notice failed",
          noticeErr instanceof Error ? noticeErr.message : noticeErr
        );
      }
    }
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
