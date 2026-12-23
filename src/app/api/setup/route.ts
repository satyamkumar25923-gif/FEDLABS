import { NextResponse } from "next/server";

import { getSetupReadiness } from "@/lib/connections/readiness";

/**
 * Reports what is configured so the dashboard can tell the truth about its
 * own state instead of showing invented accounts.
 *
 * Returns only booleans and env var NAMES - never a value, prefix or length.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getSetupReadiness(), {
    headers: { "Cache-Control": "no-store" },
  });
}
