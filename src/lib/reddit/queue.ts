import "server-only";

import { sql } from "@/lib/db/client";

/**
 * Scheduled Reddit posting.
 *
 * Read the warning in db/migrations/006 before changing anything here.
 *
 * The governing fact: a submit that fails mid-flight may still have created
 * the post. HTTP gives no way to tell a request that never arrived from one
 * whose response was lost. So this queue is built to under-post rather than
 * risk duplicating, because a missing post is an inconvenience and a duplicate
 * post in a live community gets the account banned.
 *
 * Four defences, in order of how much they matter:
 *
 *  1. Single-flight claiming. One atomic UPDATE ... RETURNING takes a row. Two
 *     concurrent workers cannot both claim it, because the second one's WHERE
 *     no longer matches. No read-then-write race.
 *
 *  2. No automatic retry. A row that fails goes to `failed` and stays there.
 *     Retrying is a human decision, because only a human can check whether the
 *     post actually appeared.
 *
 *  3. A conservative self-imposed rate limit. Reddit does not publish its real
 *     posting limits and they vary by account age and karma, so we enforce our
 *     own floor instead of discovering theirs by being banned.
 *
 *  4. A unique index on (connection, subreddit, title) for live rows, so a
 *     double-submitted form never becomes two queued posts.
 */

/**
 * Our own posting ceilings. Deliberately well below anything Reddit enforces.
 *
 * Reddit's documented guidance is roughly one post per 10 minutes for new
 * accounts, relaxing with karma. Subreddit rules are often stricter still and
 * are not machine-readable. These numbers are a floor we set ourselves.
 */
export const RATE_LIMITS = {
  /** Minimum gap between any two posts from one account, any subreddit. */
  minMinutesBetweenPosts: 10,
  /** Minimum gap between two posts from one account to the SAME subreddit. */
  minMinutesPerSubreddit: 180,
  /** Hard ceiling per account per rolling 24 hours. */
  maxPerDay: 10,
} as const;

/** How long a worker may hold a claimed row before the lock is considered stale. */
const CLAIM_MINUTES = 5;

export type QueuedPost = {
  id: string;
  connectionId: string;
  subreddit: string;
  title: string;
  body: string;
  flairId: string | null;
  scheduledFor: string;
  status: "queued" | "claimed" | "posted" | "failed" | "cancelled";
  attempts: number;
  providerUrl: string | null;
  lastError: string | null;
  createdAt: string;
  postedAt: string | null;
};

type Row = {
  id: string;
  connection_id: string;
  subreddit: string;
  title: string;
  body: string;
  flair_id: string | null;
  scheduled_for: string;
  status: QueuedPost["status"];
  attempts: number;
  provider_url: string | null;
  last_error: string | null;
  created_at: string;
  posted_at: string | null;
};

function toPost(row: Row): QueuedPost {
  return {
    id: row.id,
    connectionId: row.connection_id,
    subreddit: row.subreddit,
    title: row.title,
    body: row.body,
    flairId: row.flair_id,
    scheduledFor: row.scheduled_for,
    status: row.status,
    attempts: row.attempts,
    providerUrl: row.provider_url,
    lastError: row.last_error,
    createdAt: row.created_at,
    postedAt: row.posted_at,
  };
}

export async function listQueue(userId: string, limit = 100): Promise<QueuedPost[]> {
  const rows = (await sql()`
    select id, connection_id, subreddit, title, body, flair_id, scheduled_for,
           status, attempts, provider_url, last_error, created_at, posted_at
      from reddit_post_queue
     where user_id = ${userId}
     order by
       -- Things needing attention first, then upcoming, then history.
       case status when 'failed' then 0 when 'queued' then 1
                   when 'claimed' then 2 else 3 end,
       scheduled_for desc
     limit ${limit}
  `) as Row[];

  return rows.map(toPost);
}

export async function enqueuePost(
  userId: string,
  input: {
    connectionId: string;
    subreddit: string;
    title: string;
    body?: string;
    flairId?: string | null;
    scheduledFor?: Date;
  }
): Promise<QueuedPost> {
  const subreddit = input.subreddit.replace(/^\/?r\//, "").trim();

  const rows = (await sql()`
    insert into reddit_post_queue
      (user_id, connection_id, subreddit, title, body, flair_id, scheduled_for)
    values (
      ${userId},
      ${input.connectionId},
      ${subreddit},
      ${input.title.slice(0, 300)},
      ${input.body ?? ""},
      ${input.flairId ?? null},
      ${(input.scheduledFor ?? new Date()).toISOString()}
    )
    returning id, connection_id, subreddit, title, body, flair_id, scheduled_for,
              status, attempts, provider_url, last_error, created_at, posted_at
  `) as Row[];

  return toPost(rows[0]);
}

export async function cancelPost(userId: string, postId: string): Promise<boolean> {
  const rows = (await sql()`
    update reddit_post_queue
       set status = 'cancelled', updated_at = now()
     -- Only a row that has not been claimed. Cancelling a claimed row would
     -- leave a worker mid-send against a row marked cancelled, and we would
     -- have no idea whether it went out.
     where user_id = ${userId} and id = ${postId} and status = 'queued'
     returning id
  `) as { id: string }[];

  return rows.length > 0;
}

/**
 * Why this account may not post right now, or null if it may.
 *
 * Returns a human-readable reason rather than a boolean, because "not yet" and
 * "you have hit the daily ceiling" need different responses from the caller
 * and from the user reading the queue.
 */
export async function rateLimitBlock(
  connectionId: string,
  subreddit: string
): Promise<string | null> {
  const rows = (await sql()`
    select
      (select max(posted_at) from reddit_post_log
        where connection_id = ${connectionId})                      as last_any,
      (select max(posted_at) from reddit_post_log
        where connection_id = ${connectionId}
          and subreddit = ${subreddit})                             as last_sub,
      (select count(*) from reddit_post_log
        where connection_id = ${connectionId}
          and posted_at > now() - interval '24 hours')              as day_count
  `) as { last_any: string | null; last_sub: string | null; day_count: string }[];

  const row = rows[0];
  if (!row) return null;

  const dayCount = Number(row.day_count);
  if (dayCount >= RATE_LIMITS.maxPerDay) {
    return `Daily ceiling reached (${dayCount}/${RATE_LIMITS.maxPerDay} posts in 24h).`;
  }

  const minutesSince = (iso: string | null): number | null => {
    if (!iso) return null;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? (Date.now() - ms) / 60000 : null;
  };

  const sinceAny = minutesSince(row.last_any);
  if (sinceAny !== null && sinceAny < RATE_LIMITS.minMinutesBetweenPosts) {
    const wait = Math.ceil(RATE_LIMITS.minMinutesBetweenPosts - sinceAny);
    return `Posted ${Math.floor(sinceAny)} min ago; waiting ${wait} more min between posts.`;
  }

  const sinceSub = minutesSince(row.last_sub);
  if (sinceSub !== null && sinceSub < RATE_LIMITS.minMinutesPerSubreddit) {
    const wait = Math.ceil(RATE_LIMITS.minMinutesPerSubreddit - sinceSub);
    return `Already posted to r/${subreddit} ${Math.floor(sinceSub / 60)}h ago; waiting ${wait} more min.`;
  }

  return null;
}

/**
 * Atomically take one due post.
 *
 * The whole claim is ONE statement. Anything split into a select then an
 * update allows two workers to read the same row before either writes, which
 * is precisely how a queue double-posts.
 *
 * Note what is NOT here: stale claims are not reclaimed. If a worker died
 * holding a row, that post may or may not exist on Reddit, and only a person
 * can check. Such rows surface via `stuckPosts()` instead.
 */
export async function claimNextDuePost(
  /**
   * Restrict the claim to one user's rows. Omitted by the cron (any user's
   * due post); passed by the manual "run now" so one dashboard can never
   * send another user's post.
   */
  userId?: string
): Promise<(QueuedPost & { userId: string }) | null> {
  const onlyUser = userId ?? null;

  const rows = (await sql()`
    update reddit_post_queue
       set status = 'claimed',
           claimed_until = now() + make_interval(mins => ${CLAIM_MINUTES}),
           attempts = attempts + 1,
           updated_at = now()
     where id = (
       select id
         from reddit_post_queue
        where status = 'queued'
          and scheduled_for <= now()
          and (${onlyUser}::uuid is null or user_id = ${onlyUser}::uuid)
        order by scheduled_for
        -- Belt and braces alongside the atomic update: another worker's row is
        -- skipped rather than waited on, so a slow send cannot stall the queue.
        for update skip locked
        limit 1
     )
     returning id, user_id, connection_id, subreddit, title, body, flair_id,
               scheduled_for, status, attempts, provider_url, last_error,
               created_at, posted_at
  `) as (Row & { user_id: string })[];

  const row = rows[0];
  return row ? { ...toPost(row), userId: row.user_id } : null;
}

/** Records a confirmed send. Writes the log row in the same call. */
export async function markPosted(
  postId: string,
  connectionId: string,
  subreddit: string,
  result: { providerPostId: string | null; providerUrl: string | null }
): Promise<void> {
  await sql()`
    update reddit_post_queue
       set status = 'posted',
           provider_post_id = ${result.providerPostId},
           provider_url = ${result.providerUrl},
           posted_at = now(),
           claimed_until = null,
           last_error = null,
           updated_at = now()
     where id = ${postId}
  `;

  await sql()`
    insert into reddit_post_log (connection_id, subreddit)
    values (${connectionId}, ${subreddit})
  `;
}

/**
 * Terminal failure. Never requeued automatically - see the file header.
 */
export async function markFailed(postId: string, error: string): Promise<void> {
  await sql()`
    update reddit_post_queue
       set status = 'failed',
           last_error = ${error.slice(0, 500)},
           claimed_until = null,
           updated_at = now()
     where id = ${postId}
  `;
}

/**
 * Puts a claimed row back without counting it as a failure.
 *
 * Used only when we are CERTAIN nothing was sent - a rate-limit block checked
 * before the HTTP call, for instance. Never after a request has left.
 */
export async function releasePost(postId: string, reason: string): Promise<void> {
  await sql()`
    update reddit_post_queue
       set status = 'queued',
           claimed_until = null,
           -- The attempt did not reach Reddit, so it does not count.
           attempts = greatest(attempts - 1, 0),
           last_error = ${reason.slice(0, 500)},
           updated_at = now()
     where id = ${postId}
  `;
}

/**
 * Rows stuck in `claimed` past their lock.
 *
 * These are the dangerous ones: a worker took the row and never reported back,
 * so the post may or may not exist. They are reported, not fixed.
 */
export async function stuckPosts(userId: string): Promise<QueuedPost[]> {
  const rows = (await sql()`
    select id, connection_id, subreddit, title, body, flair_id, scheduled_for,
           status, attempts, provider_url, last_error, created_at, posted_at
      from reddit_post_queue
     where user_id = ${userId}
       and status = 'claimed'
       and claimed_until < now()
     order by scheduled_for
  `) as Row[];

  return rows.map(toPost);
}
