import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import {
  getUsableAccessToken,
  ConnectionNeedsReauthError,
} from "@/lib/connections/tokens";
import { isDatabaseConfigured } from "@/lib/db/client";
import { cacheKey, readCache, writeCache } from "@/lib/youtube/cache";
import {
  fetchOwnPosts,
  normaliseSubreddits,
  RedditApiError,
  searchPosts,
  type RedditPost,
} from "@/lib/reddit/api";
import { DEFAULT_SUBREDDITS, presetById } from "@/lib/reddit/communities";
import {
  buildRedditBenchmark,
  buildRedditSnapshot,
  findPainSignals,
  sentimentBreakdown,
  topKeywords,
  type PainSignal,
  type RedditBenchmark,
  type RedditSnapshot,
  type Keyword,
  type Sentiment,
} from "@/lib/reddit/insights";

export const dynamic = "force-dynamic";

/**
 * Reddit trend data for a TOPIC the user asked about.
 *
 * There is deliberately no "just show me what's hot" mode. A subreddit's hot
 * list is dominated by launch announcements, memes and general advice - true
 * of the community, irrelevant to whatever the user is actually working on.
 * Scraping it would spend rate limit to cache data nobody asked for and fill
 * the page with material that answers no question.
 *
 * So the order is: the user searches, THEN we read Reddit. Without a topic
 * this route returns `awaiting_topic` and makes no outbound request at all.
 *
 * Unlike YouTube there is no quota to ration: Reddit's API is free. What it
 * does have is rate limiting, so responses are cached and the remaining
 * budget Reddit reports is passed through to the UI.
 */

type CachedTrends = {
  snapshot: RedditSnapshot;
  topPosts: {
    id: string;
    title: string;
    subreddit: string;
    author: string;
    permalink: string;
    score: number;
    comments: number;
    createdAt: string;
    flair: string | null;
    excerpt: string;
  }[];
  keywords: Keyword[];
  painSignals: PainSignal[];
  sentiment: { sentiment: Sentiment; posts: number; share: number }[];
  benchmark: RedditBenchmark | null;
  subreddits: string[];
};

/** Bump when the cached payload's SHAPE changes - see the YouTube route. */
const CACHE_VERSION = 1;

const TOPIC_TTL_MINUTES = 120;

/** Below this, nothing computed from the sample is worth presenting. */
const THIN_SAMPLE = 5;

export async function GET(request: NextRequest) {
  const url = new URL(request.url);

  const topicRaw = (url.searchParams.get("topic") ?? "").trim();
  const topic = topicRaw.slice(0, 120);

  // No topic, no request. Checked before the database and before any token
  // work, so an empty search costs nothing anywhere.
  if (topic.length < 2) {
    return NextResponse.json(
      {
        state: "awaiting_topic",
        reason:
          "Search for a topic first. Reddit is only read in answer to a question, never scraped broadly.",
        suggestedSubreddits: [...DEFAULT_SUBREDDITS],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const mode = "topic" as const;

  // Subreddits may be given directly, or by preset id, or defaulted.
  const requested = url.searchParams.get("subreddits");
  const preset = url.searchParams.get("preset");
  const subreddits = requested
    ? requested.split(",")
    : preset
      ? (presetById(preset) ?? [...DEFAULT_SUBREDDITS])
      : [...DEFAULT_SUBREDDITS];

  const multi = normaliseSubreddits(subreddits);
  if (!multi) {
    return NextResponse.json(
      { state: "bad_request", reason: "No valid subreddit names were given." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { state: "not_configured", reason: "DATABASE_URL is not set." },
      { headers: { "Cache-Control": "no-store" } }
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
        { state: "not_connected" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const key = cacheKey({
      kind: "reddit-trends",
      v: CACHE_VERSION,
      mode,
      topic,
      subs: multi,
    });

    const cached = await readCache<CachedTrends>(key);
    if (cached) {
      return NextResponse.json(
        {
          state: "ok",
          mode,
          topic: topic || null,
          cached: true,
          fetchedAt: cached.fetchedAt,
          rateLimit: null,
          ...cached.payload,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const accessToken = await getUsableAccessToken(userId, reddit.id);

    // `read` is optional on our consent screen, so a user can legitimately
    // arrive here with identity-only access. Say which scope is missing
    // rather than letting Reddit answer 403 and calling it an error.
    if (!reddit.grantedScopes.includes("read")) {
      return NextResponse.json(
        {
          state: "needs_scope",
          missingScope: "read",
          reason:
            "Reading subreddit posts needs the \"Read posts and comments\" permission, which was not granted.",
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const subList = multi.split("+");

    const { posts, rateLimit } = await searchPosts(accessToken, {
      query: topic,
      subreddits: subList,
      sort: "relevance",
      time: "month",
      limit: 75,
    });

    // A niche or misspelled term returns nothing. Report that plainly instead
    // of rendering empty charts.
    if (posts.length === 0) {
      return NextResponse.json(
        {
          state: "no_results",
          mode,
          topic: topic || null,
          subreddits: subList,
          cached: false,
          rateLimit,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Benchmark against the user's own submissions where permitted. A missing
    // `history` scope or an account with no posts must not fail the request -
    // the community data is useful on its own.
    let ownPosts: RedditPost[] = [];
    if (reddit.grantedScopes.includes("history")) {
      try {
        const own = await fetchOwnPosts(accessToken, reddit.handle, 50);
        ownPosts = own.posts;
      } catch (error) {
        console.error("[trends:reddit] own-history read failed", error);
      }
    }

    const payload: CachedTrends = {
      snapshot: buildRedditSnapshot(posts),

      topPosts: [...posts]
        .sort((a, b) => b.score - a.score)
        .slice(0, 12)
        .map((p) => ({
          id: p.id,
          title: p.title,
          subreddit: p.subreddit,
          author: p.author,
          permalink: p.permalink,
          score: p.score,
          comments: p.comments,
          createdAt: p.createdAt,
          flair: p.flair,
          // Enough to judge relevance without shipping entire essays to the
          // browser - some Reddit posts run to thousands of words.
          excerpt: p.body.replace(/\s+/g, " ").slice(0, 280),
        })),

      keywords: topKeywords(posts, 20),
      painSignals: findPainSignals(posts, 5),
      sentiment: sentimentBreakdown(posts),

      benchmark: buildRedditBenchmark({
        yourPosts: ownPosts,
        referencePosts: posts,
        basis: `${posts.length} posts about "${topic}" from the last month across r/${subList.join(", r/")}`,
      }),

      subreddits: subList,
    };

    await writeCache(key, payload, TOPIC_TTL_MINUTES);

    return NextResponse.json(
      {
        state: "ok",
        mode,
        topic: topic || null,
        cached: false,
        fetchedAt: new Date().toISOString(),
        thinSample: posts.length < THIN_SAMPLE,
        rateLimit,
        ...payload,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof ConnectionNeedsReauthError) {
      return NextResponse.json(
        { state: "needs_reauth" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (error instanceof RedditApiError) {
      // 429 is normal operation under load, not a bug. Pass Reddit's own
      // retry window through so the UI can say when to try again.
      return NextResponse.json(
        {
          state: error.status === 429 ? "rate_limited" : "api_error",
          reason: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    console.error("[trends:reddit]", error);
    return NextResponse.json(
      { state: "error" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
