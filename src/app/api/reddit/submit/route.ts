import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import {
  getUsableAccessToken,
  ConnectionNeedsReauthError,
} from "@/lib/connections/tokens";
import { isDatabaseConfigured } from "@/lib/db/client";
import { isSameOrigin } from "@/lib/http/same-origin";
import { RedditApiError, submitPost } from "@/lib/reddit/api";

export const dynamic = "force-dynamic";

/**
 * Publish a text post to Reddit.
 *
 * This is the one route in the Reddit integration that WRITES to a platform on
 * the user's behalf, so it is the most careful one:
 *
 *  - Same-origin check, because there is no session to bind a CSRF token to
 *    yet. Without it any page on the internet could post as the user.
 *  - The `submit` scope is checked before calling, so a user who declined it
 *    gets a clear explanation instead of an opaque 403 from Reddit.
 *  - Nothing is retried. A failed submit may still have created the post, and
 *    a duplicate post in a real community is worse than a reported failure.
 */

const bodySchema = z.object({
  subreddit: z.string().min(1).max(50),
  title: z.string().min(1).max(300),
  body: z.string().max(40000).default(""),
  flairId: z.string().max(80).optional(),
});

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Storage is not configured." },
      { status: 409 }
    );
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

    const accessToken = await getUsableAccessToken(userId, reddit.id);

    const result = await submitPost(accessToken, {
      subreddit: parsed.data.subreddit,
      title: parsed.data.title,
      body: parsed.data.body,
      flairId: parsed.data.flairId,
    });

    return NextResponse.json(
      { ok: true, url: result.url, id: result.id },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof ConnectionNeedsReauthError) {
      return NextResponse.json(
        { error: "Reddit needs to be reconnected." },
        { status: 401 }
      );
    }

    if (error instanceof RedditApiError) {
      // Reddit's own refusal reason is the useful part - subreddit rules,
      // missing flair, karma threshold, rate limit. Pass it through verbatim;
      // it contains no credentials.
      return NextResponse.json(
        { error: error.message, retryAfterSeconds: error.retryAfterSeconds },
        { status: error.status === 429 ? 429 : 422 }
      );
    }

    console.error("[api:reddit:submit]", error);
    return NextResponse.json({ error: "Could not post to Reddit." }, { status: 500 });
  }
}
