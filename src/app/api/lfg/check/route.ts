import { NextRequest, NextResponse } from "next/server";
import { getLfgContext, lfgError, lfgJson } from "@/lib/lfg-api";
import { fetchLfgSteamSnapshot } from "@/lib/lfg-steam";
import {
  getDiscordLinkWithMembership,
  getSoloProfile,
  isActiveFamilyMember,
} from "@/lib/lfg-store";

export async function GET(req: NextRequest) {
  const ctx = getLfgContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const { user, db, apiKey } = ctx;

  if (!user) {
    return lfgJson({
      signedIn: false,
      visibility: null,
      countryHint: null,
      discord: { linked: false, username: null, belteezMember: null },
      inFamily: false,
      profile: null,
    });
  }

  try {
    const [snapshot, link, inFamily, profile] = await Promise.all([
      fetchLfgSteamSnapshot(user.steamId64, apiKey),
      getDiscordLinkWithMembership(db, user.steamId64),
      isActiveFamilyMember(db, user.steamId64),
      getSoloProfile(db, user.steamId64),
    ]);
    return lfgJson({
      signedIn: true,
      visibility: snapshot.visibility,
      countryHint: snapshot.countryHint,
      discord: {
        linked: Boolean(link),
        username: link?.discordUsername ?? null,
        belteezMember: link?.belteezMember ?? null,
      },
      inFamily,
      profile,
    });
  } catch (err) {
    console.error("LFG check failed:", err);
    return lfgError(502, "steam_unavailable", "Couldn't reach Steam. Try again in a moment.");
  }
}
