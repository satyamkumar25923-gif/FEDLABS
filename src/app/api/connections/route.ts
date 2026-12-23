import { NextResponse } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import { isDatabaseConfigured } from "@/lib/db/client";
import type { Connection } from "@/types/connections";

/**
 * Lists the current user's connections.
 *
 * Returns `Connection`, which by design carries NO tokens - see
 * src/types/connections.ts. The repository's toConnection() is the single
 * bridge from the stored row to this shape, so a token cannot reach this
 * response by accident.
 *
 * Until the database is provisioned there are genuinely zero connections, so
 * this returns an empty list rather than fabricating rows. `databaseReady`
 * lets the UI distinguish "nothing connected yet" from "not set up yet" -
 * two very different things to show a user.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  if (!isDatabaseConfigured()) {
    const empty: Connection[] = [];
    return NextResponse.json(
      { connections: empty, databaseReady: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const connections = await listConnections(getCurrentUserId());
    return NextResponse.json(
      { connections, databaseReady: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api:connections]", error);
    return NextResponse.json(
      { error: "Could not load connections." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
