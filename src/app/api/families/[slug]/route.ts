import { NextRequest, NextResponse } from "next/server";
import {
  canViewFamily,
  getSteamUserFromRequest,
  loadFamilyRecord,
  resolveMembersWithSteamIds,
} from "@/lib/family-access";
import { keepPreviousSteamIds, pruneConfirmations } from "@/lib/family-confirmation";
import {
  getConfirmedSteamIds,
  removeConfirmations,
} from "@/lib/family-confirmation-store";
import { currentSlug, renamedSlug } from "@/lib/family-slug";
import { newWaitlistSteamIds } from "@/lib/inbox";
import { createWaitlistAddedItems } from "@/lib/inbox-store";
import { latestAllowedJoinDate, validateFilledJoinDates } from "@/lib/join-dates";
import { activeLockedSlots, MAX_FAMILY_SEATS, parseLockedSlots } from "@/lib/locked-slots";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";
import {
  FamilyMemberInput,
  LockedSlot,
  STEAM_REGIONS,
  SteamRegion,
} from "@/lib/types";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

const ACTIVE_MEMBER_CONFLICT_MSG =
  "One of these active Steam accounts is already in another Steam Family. Move them to Waitlist or leave the other family first. If someone added your account to their family without asking, use Remove me at the top of the home page.";

export async function GET(req: NextRequest, context: RouteContext) {
  const db = getSteamFamDb();
  if (!db) {
    return NextResponse.json(
      { error: "Database is not configured on this server." },
      { status: 503 }
    );
  }

  const user = getSteamUserFromRequest(req);
  if (!user) {
    return NextResponse.json(
      { error: "Sign in with Steam to view this family." },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  const family = await loadFamilyRecord(db, { slug }, user.steamId64);

  if (!family) {
    return NextResponse.json(
      { error: "Family group not found." },
      { status: 404 }
    );
  }

  if (!canViewFamily(family, user.steamId64)) {
    return NextResponse.json(
      {
        error:
          "Private family: only members and waitlisted friends can view this group.",
      },
      { status: 403 }
    );
  }

  return NextResponse.json(family);
}

interface UpdateFamilyBody {
  name?: string;
  region?: SteamRegion;
  members?: FamilyMemberInput[];
  waitlist?: FamilyMemberInput[];
  lockedSlots?: LockedSlot[];
}

export async function PUT(req: NextRequest, context: RouteContext) {
  const db = getSteamFamDb();
  if (!db) {
    return NextResponse.json(
      { error: "Database is not configured on this server." },
      { status: 503 }
    );
  }

  const user = getSteamUserFromRequest(req);
  if (!user) {
    return NextResponse.json(
      { error: "Sign in with Steam to edit this family." },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`edit-family:${ip}:${slug}`, 15, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many edit attempts. Try again in ${rl.resetInSeconds}s.`,
      },
      { status: 429, headers: { "Retry-After": String(rl.resetInSeconds) } }
    );
  }

  const { data: family, error: famErr } = await db
    .from("families")
    .select("id, slug, owner_steam_id64")
    .eq("slug", (await currentSlug(db, slug).catch(() => null)) ?? slug)
    .maybeSingle();

  if (famErr || !family) {
    return NextResponse.json(
      { error: "Family group not found." },
      { status: 404 }
    );
  }

  if (family.owner_steam_id64 !== user.steamId64) {
    return NextResponse.json(
      { error: "Only the family creator can edit this roster." },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as UpdateFamilyBody;
    if (body.members) {
      // Join dates are optional when saving; one that is filled in must be real.
      const joinDates = validateFilledJoinDates(
        body.members.slice(0, 6).map((m, idx) => ({
          name: m.name?.trim() || `Member ${idx + 1}`,
          joinDate: m.joinDate,
        })),
        latestAllowedJoinDate()
      );
      if (!joinDates.ok) {
        return NextResponse.json(
          { error: joinDates.error, code: "invalid_join_dates", names: joinDates.names },
          { status: 400 }
        );
      }
    }
    if (body.lockedSlots !== undefined) {
      const parsedLocks = activeLockedSlots(parseLockedSlots(body.lockedSlots));
      const activeCount = body.members ? body.members.slice(0, MAX_FAMILY_SEATS).length : 0;
      if (activeCount + parsedLocks.length > MAX_FAMILY_SEATS) {
        return NextResponse.json(
          {
            error: `Active members (${activeCount}) + locked seats (${parsedLocks.length}) cannot exceed ${MAX_FAMILY_SEATS}.`,
          },
          { status: 400 }
        );
      }
    }

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.name && body.name.trim()) {
      patch.name = body.name.trim().slice(0, 60);
      // The link follows the name. Older links keep working, see currentSlug.
      patch.slug = renamedSlug(family.slug, String(patch.name));
    }
    if (body.region && body.region in STEAM_REGIONS) patch.region = body.region;

    const { error: patchErr } = await db.from("families").update(patch).eq("id", family.id);
    if (patchErr) throw new Error(patchErr.message);

    if (body.members) {
      const activeMembers = body.members.slice(0, 6);
      const waitlistMembers = (body.waitlist ?? []).slice(0, 6);
      const apiKey = process.env.STEAM_API_KEY;

      const [freshActive, freshWaitlist, { data: previousRows }] =
        await Promise.all([
          resolveMembersWithSteamIds(activeMembers, apiKey),
          resolveMembersWithSteamIds(waitlistMembers, apiKey),
          db
            .from("family_members")
            .select(
              "family_id, display_name, steam_input, steam_id64, join_date, is_waitlist, position"
            )
            .eq("family_id", family.id),
        ]);

      // A Steam resolve failure must not look like a removed member (it would drop consent).
      const resolvedActive = keepPreviousSteamIds(freshActive, previousRows ?? []);
      // Same for the waitlist: a Steam hiccup must not blank someone's stored ID,
      // which would hide their inbox item and send a second notice on the next save.
      const resolvedWaitlist = keepPreviousSteamIds(freshWaitlist, previousRows ?? []);

      await db.from("family_members").delete().eq("family_id", family.id);

      const rows = [
        ...resolvedActive.map((m, idx) => ({
          family_id: family.id,
          display_name: m.name.trim() || `Member ${idx + 1}`,
          steam_input: m.steamUrlOrId.trim() || m.name.trim(),
          steam_id64: m.steamId64,
          join_date: m.joinDate?.trim() || null,
          is_waitlist: false,
          position: idx,
        })),
        ...resolvedWaitlist.map((w, idx) => ({
          family_id: family.id,
          display_name: w.name.trim() || `Waitlist ${idx + 1}`,
          steam_input: w.steamUrlOrId.trim() || w.name.trim(),
          steam_id64: w.steamId64,
          join_date: null,
          is_waitlist: true,
          position: idx,
        })),
      ];

      if (rows.length > 0) {
        const { error: insErr } = await db.from("family_members").insert(rows);
        if (insErr) {
          if (previousRows && previousRows.length > 0) {
            await db.from("family_members").insert(previousRows);
          }
          if (
            insErr.code === "23505" ||
            insErr.message?.includes("uq_active_member_steam_id64")
          ) {
            return NextResponse.json(
              { error: ACTIVE_MEMBER_CONFLICT_MSG },
              { status: 409 }
            );
          }
          throw new Error(insErr.message);
        }
      }

      // Tell anyone newly put on the waitlist. Best effort: never fails the save.
      try {
        await createWaitlistAddedItems(
          db,
          family.id,
          newWaitlistSteamIds({
            previousWaitlistIds: (previousRows ?? [])
              .filter((r) => Boolean(r.is_waitlist) && typeof r.steam_id64 === "string")
              .map((r) => String(r.steam_id64)),
            nextWaitlistIds: resolvedWaitlist.map((w) => w.steamId64 ?? null),
            ownerSteamId64: user.steamId64,
            activeSteamIds: resolvedActive
              .map((m) => m.steamId64)
              .filter((id): id is string => Boolean(id)),
          })
        );
      } catch (inboxErr) {
        console.error(
          "[families PUT] inbox items failed",
          inboxErr instanceof Error ? inboxErr.message : inboxErr
        );
      }

      // Drop consent for anyone no longer holding an active seat, so re-adding
      // them later needs a fresh yes. Kept members stay confirmed.
      try {
        const activeIds = resolvedActive
          .map((m) => m.steamId64)
          .filter((id): id is string => Boolean(id));
        const confirmed = await getConfirmedSteamIds(db, family.id);
        await removeConfirmations(db, family.id, pruneConfirmations(confirmed, activeIds));
      } catch (pruneErr) {
        console.error(
          "[families PUT] confirmation prune failed",
          pruneErr instanceof Error ? pruneErr.message : pruneErr
        );
      }
    }

    if (body.lockedSlots !== undefined) {
      const parsedLocks = activeLockedSlots(parseLockedSlots(body.lockedSlots));
      const { error: delLockErr } = await db
        .from("family_locked_slots")
        .delete()
        .eq("family_id", family.id);
      if (
        delLockErr &&
        delLockErr.code !== "42P01" &&
        delLockErr.code !== "PGRST205"
      ) {
        throw new Error(delLockErr.message);
      }
      if (!delLockErr && parsedLocks.length > 0) {
        const { error: insLockErr } = await db
          .from("family_locked_slots")
          .insert(
            parsedLocks.map((s) => ({
              family_id: family.id,
              former_name: s.formerName,
              former_steam_id64: s.formerSteamId64 ?? null,
              joined_at: s.joinDate,
              unlocks_at: s.unlocksAt,
            }))
          );
        if (insLockErr) throw new Error(insLockErr.message);
      }
    }

    return NextResponse.json({ ok: true, slug: patch.slug ?? family.slug });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update family";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const db = getSteamFamDb();
  if (!db) {
    return NextResponse.json(
      { error: "Database is not configured on this server." },
      { status: 503 }
    );
  }

  const user = getSteamUserFromRequest(req);
  if (!user) {
    return NextResponse.json(
      { error: "Sign in with Steam to delete this family." },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  const { data: family, error: famErr } = await db
    .from("families")
    .select("id, owner_steam_id64")
    .eq("slug", slug)
    .maybeSingle();

  if (famErr || !family) {
    return NextResponse.json(
      { error: "Family group not found." },
      { status: 404 }
    );
  }

  if (family.owner_steam_id64 !== user.steamId64) {
    return NextResponse.json(
      { error: "Only the family creator can delete this family." },
      { status: 403 }
    );
  }

  const { error: delErr } = await db
    .from("families")
    .delete()
    .eq("id", family.id);

  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
