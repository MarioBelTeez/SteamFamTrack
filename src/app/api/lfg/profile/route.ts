import { NextRequest, NextResponse } from "next/server";
import { parseSoloProfileInput } from "@/lib/lfg";
import {
  getLfgContext,
  lfgError,
  lfgJson,
  readJsonBody,
  NO_STORE,
} from "@/lib/lfg-api";
import { fetchLfgSteamSnapshot } from "@/lib/lfg-steam";
import {
  deleteProfile,
  getDiscordLinkWithMembership,
  getSoloProfile,
  isConfirmedFamilyMember,
  listUnconfirmedMemberships,
  resetWelcomeDm,
  setProfileStatus,
  upsertSoloProfile,
} from "@/lib/lfg-store";

function notSignedIn() {
  return lfgError(401, "not_signed_in", "Sign in with Steam first.");
}

export async function GET(req: NextRequest) {
  // Polled by the wizard while waiting for the welcome DM, so allow more requests.
  const ctx = getLfgContext(req, 60);
  if (ctx instanceof NextResponse) return ctx;
  if (!ctx.user) return notSignedIn();
  try {
    return lfgJson({ profile: await getSoloProfile(ctx.db, ctx.user.steamId64) });
  } catch (err) {
    console.error("LFG profile load failed:", err);
    return lfgError(500, "server_error", "Couldn't load your LFG profile.");
  }
}

export async function POST(req: NextRequest) {
  const ctx = getLfgContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const { user, db, apiKey } = ctx;
  if (!user) return notSignedIn();

  const input = parseSoloProfileInput(await readJsonBody(req));
  if ("error" in input) return lfgError(400, "invalid_input", input.error);

  try {
    if (await isConfirmedFamilyMember(db, user.steamId64)) {
      return lfgError(
        409,
        "already_in_family",
        "You're already in a Steam Family. Family owners can list open seats from the dashboard instead."
      );
    }

    const link = await getDiscordLinkWithMembership(db, user.steamId64);
    if (!link) {
      return lfgError(412, "discord_not_linked", "Link your Discord account first.");
    }
    if (link.belteezMember !== true) {
      return lfgError(412, "not_in_guild", "Join the BelTeez Studio Discord server first.");
    }

    const snapshot = await fetchLfgSteamSnapshot(user.steamId64, apiKey);
    if (!snapshot.visibility.allPublic) {
      return lfgError(
        412,
        "not_public",
        "Your Steam profile must be fully public to be matched.",
        { visibility: snapshot.visibility }
      );
    }

    const profile = await upsertSoloProfile(db, {
      steamId64: user.steamId64,
      discordUserId: link.discordUserId,
      country: input.country,
      seeking: input.seeking,
      ownedAppids: snapshot.ownedAppids,
      wishlistAppids: snapshot.wishlistAppids,
    });
    const unconfirmedFamilies = await listUnconfirmedMemberships(db, user.steamId64);
    return lfgJson({ profile, unconfirmedFamilies }, 201);
  } catch (err) {
    console.error("LFG profile save failed:", err);
    return lfgError(500, "server_error", "Couldn't save your LFG profile. Try again.");
  }
}

export async function PATCH(req: NextRequest) {
  const ctx = getLfgContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const { user, db, apiKey } = ctx;
  if (!user) return notSignedIn();

  const body = (await readJsonBody(req)) as { action?: unknown } | null;
  const action = body && typeof body === "object" ? body.action : null;
  if (action !== "pause" && action !== "resume" && action !== "retry_dm") {
    return lfgError(400, "invalid_input", "Unknown action.");
  }

  try {
    const profile = await getSoloProfile(db, user.steamId64);
    if (!profile) return lfgError(404, "no_profile", "You're not in the LFG pool.");

    if (action === "pause") {
      await setProfileStatus(db, profile.id, "paused", "user");
    } else if (action === "retry_dm") {
      if (profile.status !== "dm_blocked") {
        return lfgError(409, "not_blocked", "Your welcome DM isn't blocked.");
      }
      await resetWelcomeDm(db, profile.id);
    } else {
      const snapshot = await fetchLfgSteamSnapshot(user.steamId64, apiKey);
      if (!snapshot.visibility.allPublic) {
        return lfgError(
          412,
          "not_public",
          "Your Steam profile must be fully public to be matched.",
          { visibility: snapshot.visibility }
        );
      }
      await setProfileStatus(db, profile.id, "active", null);
    }
    return lfgJson({ profile: await getSoloProfile(db, user.steamId64) });
  } catch (err) {
    console.error("LFG profile update failed:", err);
    return lfgError(500, "server_error", "Couldn't update your LFG profile.");
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = getLfgContext(req);
  if (ctx instanceof NextResponse) return ctx;
  if (!ctx.user) return notSignedIn();
  try {
    const profile = await getSoloProfile(ctx.db, ctx.user.steamId64);
    if (profile) await deleteProfile(ctx.db, profile.id);
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  } catch (err) {
    console.error("LFG profile delete failed:", err);
    return lfgError(500, "server_error", "Couldn't remove your LFG profile.");
  }
}
