import { NextResponse, type NextRequest } from "next/server";

import { isDatabaseConfigured } from "@/lib/db/client";
import { authorizeCron } from "@/lib/http/cron-auth";
import { runWatch } from "@/lib/reddit/runner";
import { dueWatches } from "@/lib/reddit/watches";

export const dynamic = "force-dynamic";

/**
 * Scheduled Reddit reading.
 *
 * Every watch carries a topic the user searched for and chose to keep (see
 * migration 007), so this job re-asks known questions - it never crawls
 * communities broadly. If a watch somehow has no topic it is skipped rather
 * than falling back to a hot listing.
 *
 * Runs every due watch and writes the result into trend_cache under exactly
 * the key the Trends route reads, so a warm cache is indistinguishable from a
 * fresh fetch - the page just becomes instant and keeps working while Reddit
 * is rate limiting us.
 *
 * Safety properties:
 *  - Authenticated. See lib/http/cron-auth.
 *  - Bounded: at most MAX_PER_TICK watches per invocation, so one tick cannot
 *    fire fifty requests at Reddit and earn a ban.
 *  - Sequential, with a gap between watches, for the same reason.
 *  - One watch failing never aborts the tick; each is recorded independently.
 */

/** Ceiling per invocation. With a 15-minute minimum interval this is ample. */
const MAX_PER_TICK = 8;

/** Gap between consecutive Reddit calls within one tick. */
const SPACING_MS = 1_200;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function GET(request: NextRequest) {
  const auth = authorizeCron(request);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.reason },
      { status: auth.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not set." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const watches = await dueWatches(MAX_PER_TICK);
  const results: {
    watch: string;
    status: string;
    posts?: number;
    error?: string;
  }[] = [];

  // Tokens are per user and a token refresh is not free, so they are fetched
  // once per user rather than once per watch.
  const tokenCache = new Map<string, string | null>();

  for (const [index, watch] of watches.entries()) {
    if (index > 0) await sleep(SPACING_MS);

    // The per-watch logic lives in lib/reddit/runner so the "run now"
    // button executes exactly this code path. It records every outcome on
    // the watch row itself; this loop only summarises and decides whether
    // to keep going.
    const outcome = await runWatch(watch, { tokenCache });

    if (outcome.status === "skipped") {
      results.push({ watch: watch.label, status: "skipped" });
      continue;
    }

    if (outcome.status === "error") {
      results.push({ watch: watch.label, status: "error", error: outcome.error });

      // A 429 applies to the whole app, not one watch. Stop the tick rather
      // than spending the remaining watches earning a longer ban.
      if (outcome.reason === "rate_limited") {
        results.push({ watch: "(tick)", status: "aborted", error: "Rate limited." });
        break;
      }
      continue;
    }

    results.push({ watch: watch.label, status: outcome.status, posts: outcome.postsSeen });
  }

  return NextResponse.json(
    { ok: true, ranAt: new Date().toISOString(), due: watches.length, results },
    { headers: { "Cache-Control": "no-store" } }
  );
}
