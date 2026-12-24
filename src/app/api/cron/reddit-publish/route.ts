import { NextResponse, type NextRequest } from "next/server";

import { isDatabaseConfigured } from "@/lib/db/client";
import { authorizeCron } from "@/lib/http/cron-auth";
import { publishNextDue } from "@/lib/reddit/runner";

export const dynamic = "force-dynamic";

/**
 * Scheduled Reddit posting.
 *
 * ONE post per invocation. Not a batch.
 *
 * That is the single most important decision in this file. Batching would mean
 * that a crash halfway through leaves an unknown number of posts sent and an
 * unknown number claimed, with no way to tell which. One post per tick means
 * the worst case is exactly one ambiguous row, and the schedule's own cadence
 * becomes the rate limit.
 *
 * Order of operations, which is deliberate:
 *   1. Claim atomically          - nobody else can take this row
 *   2. Check the rate limit      - BEFORE the HTTP call, so a block is a
 *                                  release, not a failure
 *   3. Send                      - the irreversible step
 *   4. Record the outcome        - success writes the log row that feeds (2)
 *
 * A failure after step 3 is terminal and never auto-retried, because we cannot
 * know whether the post exists.
 *
 * The steps themselves live in lib/reddit/runner (publishNextDue), shared with
 * the manual "run now" route. This file only authenticates the scheduler and
 * translates the outcome into its historical response shape.
 */

export async function POST(request: NextRequest) {
  return run(request);
}

/**
 * GET is accepted because Vercel Schedules issue GET for HTTP path targets.
 * It is not idempotent, which GET is supposed to be - but the authenticated
 * secret, not the method, is what protects it, and a scheduler that can only
 * send GET would otherwise be unable to drive the queue at all.
 */
export async function GET(request: NextRequest) {
  return run(request);
}

async function run(request: NextRequest) {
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

  const result = await publishNextDue();
  const headers = { "Cache-Control": "no-store" };

  switch (result.outcome) {
    case "nothing_due":
      return NextResponse.json(
        { ok: true, claimed: false, reason: "Nothing due." },
        { headers }
      );

    case "rate_limited":
      return NextResponse.json(
        { ok: true, claimed: true, sent: false, deferred: result.reason, postId: result.post.id },
        { headers }
      );

    case "deferred":
      return NextResponse.json(
        { ok: true, claimed: true, sent: false, deferred: "token_unavailable" },
        { headers }
      );

    case "failed":
      return NextResponse.json(
        {
          ok: true,
          claimed: true,
          sent: false,
          failed: result.stage === "needs_reauth" ? "needs_reauth" : result.reason,
          postId: result.post.id,
        },
        { headers }
      );

    case "posted":
      return NextResponse.json(
        {
          ok: true,
          claimed: true,
          sent: true,
          postId: result.post.id,
          subreddit: result.post.subreddit,
          url: result.url,
        },
        { headers }
      );
  }
}
