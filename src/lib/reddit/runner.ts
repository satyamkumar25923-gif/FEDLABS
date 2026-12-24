import "server-only";

import { listConnections } from "@/lib/connections/repo";
import {
  getUsableAccessToken,
  ConnectionNeedsReauthError,
} from "@/lib/connections/tokens";
import { cacheKey, writeCache } from "@/lib/youtube/cache";

import { RedditApiError, searchPosts, submitPost } from "./api";
import {
  buildRedditSnapshot,
  findPainSignals,
  sentimentBreakdown,
  topKeywords,
} from "./insights";
import {
  claimNextDuePost,
  markFailed,
  markPosted,
  rateLimitBlock,
  releasePost,
  type QueuedPost,
} from "./queue";
import { recordWatchRun, type RedditWatch } from "./watches";

/**
 * The two Reddit jobs, as plain functions.
 *
 * Both used to live inline in their cron routes. They are pulled out here so
 * that the scheduled tick and the "run now" button in the UI execute exactly
 * the same code. Two copies of "how a watch runs" would drift, and the copy
 * that drifted would be the one nobody tested - usually the manual one, since
 * it only runs when someone is watching.
 *
 * Nothing in this file decides WHEN to run. Callers do: the cron routes pick
 * due work, the manual routes pick what the user clicked.
 */

/* -------------------------------------------------------------------------
 * Watches (reading)
 * ---------------------------------------------------------------------- */

/**
 * Must match the Trends route, or the scheduler warms a cache nobody reads.
 * Both constants are deliberately duplicated rather than shared, so that
 * bumping one and forgetting the other shows up as a cache miss rather than a
 * silently wrong payload.
 */
const CACHE_VERSION = 1;
const TOPIC_TTL_MINUTES = 120;

export type WatchRunOutcome =
  | { status: "ok"; postsSeen: number }
  | { status: "no_results"; postsSeen: 0 }
  | {
      status: "skipped";
      /** Why nothing was fetched. Uses the Trends route's state words. */
      reason: "not_connected" | "no_topic";
      error: string;
    }
  | {
      status: "error";
      reason: "needs_reauth" | "rate_limited" | "api_error" | "error";
      error: string;
      retryAfterSeconds: number | null;
    };

/**
 * Run one watch: search Reddit for its topic, write the result into
 * trend_cache under the key the Trends route reads, and record the run.
 *
 * Every outcome is recorded on the watch row, including skips, so the
 * failure streak (and auto-disable after FAILURE_LIMIT) behaves the same
 * whether the run was scheduled or manual.
 *
 * `tokenCache` lets a caller running many watches fetch each user's token
 * once. A refresh is not free, and the cron tick may hold several watches for
 * the same user. A token lookup that throws is NOT cached, so the next watch
 * for that user tries again - same as before the refactor.
 */
export async function runWatch(
  watch: RedditWatch & { userId: string },
  opts: { tokenCache?: Map<string, string | null> } = {}
): Promise<WatchRunOutcome> {
  const tokenCache = opts.tokenCache ?? new Map<string, string | null>();

  try {
    let accessToken = tokenCache.get(watch.userId);

    if (accessToken === undefined) {
      const connections = await listConnections(watch.userId);
      const reddit = connections.find(
        (c) => c.platform === "reddit" && c.status === "connected"
      );

      accessToken = reddit
        ? await getUsableAccessToken(watch.userId, reddit.id)
        : null;

      tokenCache.set(watch.userId, accessToken);
    }

    if (!accessToken) {
      // Not an error worth escalating - the user disconnected Reddit. Record
      // it and move on; the watch disables itself if this persists.
      const error = "No connected Reddit account.";
      await recordWatchRun(watch.id, { status: "skipped", error });
      return { status: "skipped", reason: "not_connected", error };
    }

    // Defence in depth: the column is NOT NULL, but a skipped watch is a far
    // better failure than silently scraping a whole community.
    if (!watch.topic?.trim()) {
      const error = "Watch has no topic; broad scraping is not performed.";
      await recordWatchRun(watch.id, { status: "skipped", error });
      return { status: "skipped", reason: "no_topic", error };
    }

    const { posts } = await searchPosts(accessToken, {
      query: watch.topic,
      subreddits: watch.subreddits,
      sort: "relevance",
      time: "month",
      limit: 75,
    });

    if (posts.length === 0) {
      await recordWatchRun(watch.id, { status: "no_results" });
      return { status: "no_results", postsSeen: 0 };
    }

    const key = cacheKey({
      kind: "reddit-trends",
      v: CACHE_VERSION,
      mode: "topic",
      topic: watch.topic,
      subs: watch.subreddits.join("+"),
    });

    await writeCache(
      key,
      {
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
            excerpt: p.body.replace(/\s+/g, " ").slice(0, 280),
          })),
        keywords: topKeywords(posts, 20),
        painSignals: findPainSignals(posts, 5),
        sentiment: sentimentBreakdown(posts),
        benchmark: null,
        subreddits: watch.subreddits,
      },
      // Outlive the watch interval, or the cache expires before the next run
      // and the page fetches live anyway - defeating the whole point.
      Math.max(watch.intervalMinutes + 10, TOPIC_TTL_MINUTES)
    );

    await recordWatchRun(watch.id, { status: "ok" });
    return { status: "ok", postsSeen: posts.length };
  } catch (error) {
    const message =
      error instanceof ConnectionNeedsReauthError
        ? "Reddit needs reconnecting."
        : error instanceof RedditApiError
          ? error.message
          : "Unexpected failure.";

    if (
      !(error instanceof RedditApiError) &&
      !(error instanceof ConnectionNeedsReauthError)
    ) {
      console.error("[reddit:runWatch]", error);
    }

    await recordWatchRun(watch.id, { status: "error", error: message });

    return {
      status: "error",
      reason:
        error instanceof ConnectionNeedsReauthError
          ? "needs_reauth"
          : error instanceof RedditApiError
            ? error.status === 429
              ? "rate_limited"
              : "api_error"
            : "error",
      error: message,
      retryAfterSeconds:
        error instanceof RedditApiError ? error.retryAfterSeconds : null,
    };
  }
}

/* -------------------------------------------------------------------------
 * Queue (posting)
 * ---------------------------------------------------------------------- */

export type PublishOutcome =
  | { outcome: "nothing_due" }
  /** Our own limiter said "not yet". The row went back to the queue untouched. */
  | {
      outcome: "rate_limited";
      post: QueuedPost;
      reason: string;
      /** Parsed from the limiter's message; null for the daily ceiling. */
      waitMinutes: number | null;
    }
  /** Could not get a token for a reason other than reauth. Row released. */
  | { outcome: "deferred"; post: QueuedPost; reason: "token_unavailable" }
  /** Terminal. The row is marked failed and never retried automatically. */
  | {
      outcome: "failed";
      post: QueuedPost;
      stage: "needs_reauth" | "send";
      reason: string;
    }
  | { outcome: "posted"; post: QueuedPost; url: string | null };

/**
 * Publish at most ONE due post. Not a batch.
 *
 * That is the single most important decision here. Batching would mean that
 * a crash halfway through leaves an unknown number of posts sent and an
 * unknown number claimed, with no way to tell which. One post per call means
 * the worst case is exactly one ambiguous row, and the caller's cadence
 * becomes the rate limit.
 *
 * Order of operations, which is deliberate:
 *   1. Claim atomically          - nobody else can take this row
 *   2. Check the rate limit      - BEFORE the HTTP call, so a block is a
 *                                  release, not a failure
 *   3. Send                      - the irreversible step
 *   4. Record the outcome        - success writes the log row that feeds (2)
 *
 * A failure after step 3 is terminal and never auto-retried, because we
 * cannot know whether the post exists.
 *
 * `userId` restricts the claim to one user's rows. The cron passes nothing
 * (any user's due post); the manual "run now" passes the local user, so a
 * button in one person's dashboard can never send someone else's post.
 */
export async function publishNextDue(
  opts: { userId?: string } = {}
): Promise<PublishOutcome> {
  const claimed = await claimNextDuePost(opts.userId);
  if (!claimed) return { outcome: "nothing_due" };

  const { userId, ...post } = claimed;

  // Step 2. Checked after claiming so the check is serialised with the claim,
  // and before sending so a block costs nothing.
  const blocked = await rateLimitBlock(post.connectionId, post.subreddit);
  if (blocked) {
    await releasePost(post.id, blocked);
    const wait = /waiting (\d+) more min/.exec(blocked);
    return {
      outcome: "rate_limited",
      post,
      reason: blocked,
      waitMinutes: wait ? Number(wait[1]) : null,
    };
  }

  let accessToken: string;
  try {
    accessToken = await getUsableAccessToken(userId, post.connectionId);
  } catch (error) {
    // Nothing has been sent, so this is safely a release rather than a
    // failure - except for reauth, which will not fix itself on the next tick.
    if (error instanceof ConnectionNeedsReauthError) {
      const reason = "Reddit needs to be reconnected before posting.";
      await markFailed(post.id, reason);
      return { outcome: "failed", post, stage: "needs_reauth", reason };
    }

    await releasePost(post.id, "Could not read the access token.");
    console.error("[reddit:publishNextDue] token error", error);
    return { outcome: "deferred", post, reason: "token_unavailable" };
  }

  // Step 3. Past this line nothing is retried.
  try {
    const result = await submitPost(accessToken, {
      subreddit: post.subreddit,
      title: post.title,
      body: post.body,
      flairId: post.flairId ?? undefined,
    });

    await markPosted(post.id, post.connectionId, post.subreddit, {
      providerPostId: result.id,
      providerUrl: result.url,
    });

    return { outcome: "posted", post, url: result.url };
  } catch (error) {
    const message =
      error instanceof RedditApiError
        ? error.message
        : "Unexpected failure while posting.";

    if (!(error instanceof RedditApiError)) {
      console.error("[reddit:publishNextDue]", error);
    }

    // Terminal. Even a 429 is not requeued here: Reddit sometimes returns 429
    // for a submission it accepted, and a duplicate in a live community is
    // worse than a post that needs a human to re-queue it.
    await markFailed(post.id, message);
    return { outcome: "failed", post, stage: "send", reason: message };
  }
}
