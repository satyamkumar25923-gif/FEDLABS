import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import { isDatabaseConfigured } from "@/lib/db/client";
import { isSameOrigin } from "@/lib/http/same-origin";
import {
  cancelPost,
  enqueuePost,
  listQueue,
  rateLimitBlock,
  stuckPosts,
  RATE_LIMITS,
} from "@/lib/reddit/queue";

export const dynamic = "force-dynamic";

/**
 * The scheduled-posting queue.
 *
 * Queueing a post is not the same as posting it: nothing here contacts Reddit.
 * The worker at /api/cron/reddit-publish does that, one post per tick. This
 * route only writes rows, which keeps the irreversible action in exactly one
 * place.
 *
 * GET also reports `stuck` rows - claimed but never confirmed. Those are the
 * ones where a post may or may not exist on Reddit, and no automated process
 * will touch them, so surfacing them is the entire remedy.
 */

const enqueueSchema = z.object({
  subreddit: z.string().min(1).max(50),
  title: z.string().min(1).max(300),
  body: z.string().max(40000).optional(),
  flairId: z.string().max(80).nullable().optional(),
  // ISO timestamp. Omitted means "as soon as the worker next runs".
  scheduledFor: z.string().datetime().optional(),
});

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { queue: [], stuck: [], databaseReady: false, limits: RATE_LIMITS },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const userId = getCurrentUserId();
    const [queue, stuck] = await Promise.all([
      listQueue(userId),
      stuckPosts(userId),
    ]);

    return NextResponse.json(
      { queue, stuck, databaseReady: true, limits: RATE_LIMITS },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api:reddit:queue] list failed", error);
    return NextResponse.json({ error: "Could not load the queue." }, { status: 500 });
  }
}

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

  const parsed = enqueueSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 }
    );
  }

  try {
    const userId = getCurrentUserId();
    const connections = await listConnections(userId);
    const reddit = connections.find(
      (c) => c.platform === "reddit" && c.status === "connected"
    );

    if (!reddit) {
      return NextResponse.json(
        { error: "No Reddit account is connected." },
        { status: 409 }
      );
    }

    if (!reddit.grantedScopes.includes("submit")) {
      return NextResponse.json(
        {
          error:
            'Posting needs the "Post on your behalf" permission, which was not granted. Reconnect Reddit and include it.',
          missingScope: "submit",
        },
        { status: 403 }
      );
    }

    const subreddit = parsed.data.subreddit.replace(/^\/?r\//, "").trim();

    const post = await enqueuePost(userId, {
      connectionId: reddit.id,
      subreddit,
      title: parsed.data.title,
      body: parsed.data.body,
      flairId: parsed.data.flairId ?? null,
      scheduledFor: parsed.data.scheduledFor
        ? new Date(parsed.data.scheduledFor)
        : undefined,
    });

    // Advisory only - the worker re-checks at send time, which is the check
    // that counts. Reported now so the UI can say "this will wait" rather than
    // implying it goes out immediately.
    const willWaitFor = await rateLimitBlock(reddit.id, subreddit);

    return NextResponse.json({ ok: true, post, willWaitFor }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not queue the post.";
    const duplicate = message.includes("reddit_post_queue_no_dupes");

    if (!duplicate) console.error("[api:reddit:queue] enqueue failed", error);

    return NextResponse.json(
      {
        error: duplicate
          ? "That exact title is already queued or posted to this subreddit."
          : message,
      },
      { status: duplicate ? 409 : 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id." }, { status: 400 });
  }

  const cancelled = await cancelPost(getCurrentUserId(), id);

  return cancelled
    ? NextResponse.json({ ok: true })
    : NextResponse.json(
        {
          error:
            "Not cancellable. It is already sending, sent, or does not exist.",
        },
        { status: 409 }
      );
}
