import { NextRequest, NextResponse } from "next/server";
import {
  getSteamUserFromRequest,
  loadFamilyRecord,
} from "@/lib/family-access";
import { canEditFamilyCart } from "@/lib/family-cart";
import {
  parseLiveSpinStartPayload,
  type LiveSpinStatus,
} from "@/lib/live-spin";
import {
  getLiveSpin,
  startLiveSpin,
  updateLiveSpinStatus,
} from "@/lib/live-spin-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

type Resolved =
  | { error: NextResponse }
  | {
      db: NonNullable<ReturnType<typeof getSteamFamDb>>;
      familyId: string;
      steamId64: string;
      personaName: string;
    };

async function resolveSpinAccess(
  req: NextRequest,
  context: RouteContext
): Promise<Resolved> {
  const db = getSteamFamDb();
  if (!db) {
    return {
      error: NextResponse.json(
        { error: "Database is not configured on this server." },
        { status: 503 }
      ),
    };
  }

  const user = getSteamUserFromRequest(req);
  if (!user) {
    return {
      error: NextResponse.json(
        { error: "Sign in with Steam to join live spins." },
        { status: 401 }
      ),
    };
  }

  const { slug } = await context.params;
  const family = await loadFamilyRecord(db, { slug }, user.steamId64);
  if (!family) {
    return {
      error: NextResponse.json(
        { error: "Family group not found." },
        { status: 404 }
      ),
    };
  }

  if (!canEditFamilyCart(family.userRole)) {
    return {
      error: NextResponse.json(
        { error: "Only members of this family can join its live spin." },
        { status: 403 }
      ),
    };
  }

  return {
    db,
    familyId: family.id,
    steamId64: user.steamId64,
    personaName: user.personaName,
  };
}

export async function GET(req: NextRequest, context: RouteContext) {
  const access = await resolveSpinAccess(req, context);
  if ("error" in access) return access.error;

  try {
    const spin = await getLiveSpin(access.db, access.familyId);
    // `now` lets every screen run the wheel on the same clock.
    return NextResponse.json({ spin, now: Date.now() });
  } catch (error) {
    console.error("[live-spin] get failed:", error);
    return NextResponse.json(
      { error: "Could not load live spin." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  const access = await resolveSpinAccess(req, context);
  if ("error" in access) return access.error;

  const { slug } = await context.params;
  const rl = checkRateLimit(
    `live-spin:${access.steamId64}:${slug}`,
    30,
    10 * 60 * 1000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many live spins. Try again in ${rl.resetInSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.resetInSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }

  const payload = parseLiveSpinStartPayload(body);
  if (!payload) {
    return NextResponse.json(
      { error: "Invalid live spin payload." },
      { status: 400 }
    );
  }

  try {
    const spin = await startLiveSpin(
      access.db,
      access.familyId,
      access.steamId64,
      access.personaName,
      payload
    );
    return NextResponse.json({ spin, now: Date.now() });
  } catch (error) {
    console.error("[live-spin] start failed:", error);
    return NextResponse.json(
      { error: "Could not start live spin." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  const access = await resolveSpinAccess(req, context);
  if ("error" in access) return access.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }

  const parsed = body as { spinId?: unknown; status?: unknown } | null;
  const spinId =
    typeof parsed?.spinId === "string" && parsed.spinId.trim().length > 0
      ? parsed.spinId.trim()
      : null;
  const status: LiveSpinStatus | null =
    parsed?.status === "claimed" || parsed?.status === "closed"
      ? parsed.status
      : null;

  if (!spinId || !status) {
    return NextResponse.json(
      { error: "Send spinId and status (claimed or closed)." },
      { status: 400 }
    );
  }

  try {
    const spin = await updateLiveSpinStatus(
      access.db,
      access.familyId,
      spinId,
      status
    );
    return NextResponse.json({ spin });
  } catch (error) {
    console.error("[live-spin] update failed:", error);
    return NextResponse.json(
      { error: "Could not update live spin." },
      { status: 500 }
    );
  }
}
