import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { setPrimaryConnection } from "@/lib/connections/repo";
import { isSameOrigin } from "@/lib/http/same-origin";

export const dynamic = "force-dynamic";

/** Make this account the primary one for its platform. */
export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/connections/[id]/primary">
) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  const { id } = await ctx.params;

  try {
    const ok = await setPrimaryConnection(getCurrentUserId(), id);
    if (!ok) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api:connections:primary]", error);
    return NextResponse.json({ error: "Could not set primary." }, { status: 500 });
  }
}
