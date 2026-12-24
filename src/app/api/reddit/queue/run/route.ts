import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { isDatabaseConfigured } from "@/lib/db/client";
import { isSameOrigin } from "@/lib/http/same-origin";
import { publishNextDue } from "@/lib/reddit/runner";

export const dynamic = "force-dynamic";

/**
 * "Publish next due post now", for the local user.
 *
 * This exists because Vercel schedules do not fire on a laptop: without it,
 * a queued post in local development would sit there forever. It calls the
 * exact publishNextDue the cron uses - same claim, same rate-limit check
 * before sending, same "never retry a send" rule - restricted to the current
 * user's rows. Clicking it twice cannot double-post: the second click either
 * finds nothing due or is blocked by the spacing limit.
 *
 * No body. There is nothing to choose: the queue decides which post is next.
 */

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, outcome: "failed", state: "not_configured", reason: "DATABASE_URL is not set." },
      { headers: noStore }
    );
  }

  try {
    const result = await publishNextDue({ userId: getCurrentUserId() });

    switch (result.outcome) {
      case "nothing_due":
        return NextResponse.json(
          { ok: true, outcome: "nothing_due" },
          { headers: noStore }
        );

      case "rate_limited":
        return NextResponse.json(
          {
            ok: true,
            outcome: "rate_limited",
            // The snapshot was taken at claim time; it has since been released.
            post: { ...result.post, status: "queued", lastError: result.reason },
            waitMinutes: result.waitMinutes,
            reason: result.reason,
          },
          { headers: noStore }
        );

      case "deferred":
        // Nothing was sent and the row is back in the queue. Not "failed":
        // the post is still pending and will be tried again.
        return NextResponse.json(
          {
            ok: true,
            outcome: "deferred",
            post: { ...result.post, status: "queued" },
            reason: "Could not read the Reddit access token; the post was put back in the queue.",
          },
          { headers: noStore }
        );

      case "failed":
        return NextResponse.json(
          {
            ok: false,
            outcome: "failed",
            post: { ...result.post, status: "failed", lastError: result.reason },
            state: result.stage === "needs_reauth" ? "needs_reauth" : "api_error",
            reason: result.reason,
          },
          { headers: noStore }
        );

      case "posted":
        return NextResponse.json(
          { ok: true, outcome: "posted", post: { ...result.post, providerUrl: result.url, status: "posted" } },
          { headers: noStore }
        );
    }
  } catch (error) {
    console.error("[api:reddit:queue:run]", error);
    return NextResponse.json(
      { ok: false, outcome: "failed", state: "error", reason: "Could not run the queue." },
      { status: 500, headers: noStore }
    );
  }
}
