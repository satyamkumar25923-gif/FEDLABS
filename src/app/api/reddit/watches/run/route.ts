import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import { isDatabaseConfigured } from "@/lib/db/client";
import { isSameOrigin } from "@/lib/http/same-origin";
import { runWatch } from "@/lib/reddit/runner";
import { getWatch } from "@/lib/reddit/watches";

export const dynamic = "force-dynamic";

/**
 * "Run now" for one saved watch.
 *
 * Executes the same runWatch the scheduler uses, so the result lands in
 * trend_cache under the key GET /api/trends/reddit reads. The UI then calls
 * that route with the watch's topic and subreddits and gets the fresh data
 * from cache - this route does not return the analysis itself, because two
 * shapes for the same data would drift.
 *
 * The due time is ignored: the user asked for it now. A DISABLED watch also
 * runs, deliberately - clicking "run" on a watch that switched itself off is
 * how someone checks whether the problem is fixed before re-enabling it. The
 * run is recorded like any other, so a success resets the failure streak but
 * does not flip `enabled` back on; re-enabling stays an explicit decision.
 *
 * Responses use the Trends route's state vocabulary so the UI can share one
 * set of messages.
 */

const bodySchema = z.object({ id: z.string().uuid() });

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, state: "not_configured", reason: "DATABASE_URL is not set." },
      { headers: noStore }
    );
  }

  try {
    const userId = getCurrentUserId();
    const watch = await getWatch(userId, parsed.data.id);

    if (!watch) {
      return NextResponse.json(
        { ok: false, state: "not_found", reason: "No such watch." },
        { status: 404, headers: noStore }
      );
    }

    // Checked here, before runWatch, for two reasons: a missing scope is not
    // the watch's fault so it should not count toward its failure streak, and
    // it deserves a specific message rather than Reddit's bare 403.
    const connections = await listConnections(userId);
    const reddit = connections.find(
      (c) => c.platform === "reddit" && c.status === "connected"
    );

    if (!reddit) {
      return NextResponse.json(
        { ok: false, state: "not_connected", reason: "No Reddit account is connected." },
        { headers: noStore }
      );
    }

    if (!reddit.grantedScopes.includes("read")) {
      return NextResponse.json(
        {
          ok: false,
          state: "needs_scope",
          missingScope: "read",
          reason:
            'Reading subreddit posts needs the "Read posts and comments" permission, which was not granted.',
        },
        { headers: noStore }
      );
    }

    const outcome = await runWatch(watch);
    const common = { topic: watch.topic, subreddits: watch.subreddits };

    if (outcome.status === "ok" || outcome.status === "no_results") {
      return NextResponse.json(
        { ok: true, status: outcome.status, postsSeen: outcome.postsSeen, ...common },
        { headers: noStore }
      );
    }

    if (outcome.status === "skipped") {
      return NextResponse.json(
        { ok: false, state: outcome.reason, reason: outcome.error, ...common },
        { headers: noStore }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        state: outcome.reason,
        reason: outcome.error,
        retryAfterSeconds: outcome.retryAfterSeconds,
        ...common,
      },
      { status: outcome.reason === "error" ? 500 : 200, headers: noStore }
    );
  } catch (error) {
    console.error("[api:reddit:watches:run]", error);
    return NextResponse.json(
      { ok: false, state: "error", reason: "Could not run the watch." },
      { status: 500, headers: noStore }
    );
  }
}
