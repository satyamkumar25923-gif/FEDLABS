import "server-only";

import { sql } from "@/lib/db/client";

import { normaliseSubreddits } from "./api";

/**
 * Scheduled Reddit reading.
 *
 * A "watch" is a saved question - these communities, THIS topic, re-asked
 * every N minutes. The answers land in the existing trend_cache, so
 * the Trends page reads them for free whether or not anyone was looking when
 * the scrape ran.
 *
 * Reading is idempotent, so this file can be simple. The posting queue, which
 * is not idempotent, is deliberately much more careful.
 */

/**
 * Consecutive failures before a watch disables itself.
 *
 * A watch that has failed five times in a row is misconfigured (deleted
 * subreddit, revoked scope) or Reddit is refusing us. Either way, continuing
 * to call every interval forever is how an app earns a rate-limit ban. It
 * stops and reports instead, and a human re-enables it.
 */
export const FAILURE_LIMIT = 5;

export type RedditWatch = {
  id: string;
  label: string;
  subreddits: string[];
  /** Required. A watch without a topic scrapes noise - see migration 007. */
  topic: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  failureCount: number;
};

type Row = {
  id: string;
  label: string;
  subreddits: string[];
  topic: string;
  interval_minutes: number;
  enabled: boolean;
  last_run_at: string | null;
  last_status: string | null;
  last_error: string | null;
  failure_count: number;
};

function toWatch(row: Row): RedditWatch {
  return {
    id: row.id,
    label: row.label,
    subreddits: row.subreddits,
    topic: row.topic,
    intervalMinutes: row.interval_minutes,
    enabled: row.enabled,
    lastRunAt: row.last_run_at,
    lastStatus: row.last_status,
    lastError: row.last_error,
    failureCount: row.failure_count,
  };
}

export async function listWatches(userId: string): Promise<RedditWatch[]> {
  const rows = (await sql()`
    select id, label, subreddits, topic, interval_minutes, enabled,
           last_run_at, last_status, last_error, failure_count
      from reddit_watches
     where user_id = ${userId}
     order by created_at
  `) as Row[];

  return rows.map(toWatch);
}

export async function createWatch(
  userId: string,
  input: {
    label: string;
    subreddits: string[];
    /** Required: the question this watch re-asks. */
    topic: string;
    intervalMinutes?: number;
  }
): Promise<RedditWatch> {
  // Normalise through the same helper the API client uses, so a watch can
  // never store a subreddit name that would later fail to fetch.
  const clean = normaliseSubreddits(input.subreddits).split("+").filter(Boolean);
  if (clean.length === 0) {
    throw new Error("No valid subreddit names.");
  }

  // Enforced by a NOT NULL plus a check constraint as well. Checked here so
  // the caller gets a sentence rather than a constraint violation.
  const topic = input.topic.trim();
  if (!topic) {
    throw new Error(
      "A topic is required. Search for it first, then save that search as a watch."
    );
  }

  // The DB constraint also enforces this; checking here gives a readable
  // message instead of a raw constraint violation.
  const interval = Math.max(15, Math.min(input.intervalMinutes ?? 60, 10080));

  const rows = (await sql()`
    insert into reddit_watches (user_id, label, subreddits, topic, interval_minutes)
    values (
      ${userId},
      ${input.label.slice(0, 80)},
      ${clean},
      ${topic.slice(0, 120)},
      ${interval}
    )
    returning id, label, subreddits, topic, interval_minutes, enabled,
              last_run_at, last_status, last_error, failure_count
  `) as Row[];

  return toWatch(rows[0]);
}

export async function setWatchEnabled(
  userId: string,
  watchId: string,
  enabled: boolean
): Promise<boolean> {
  const rows = (await sql()`
    update reddit_watches
       set enabled = ${enabled},
           -- Re-enabling is an explicit human decision that the problem is
           -- fixed, so the failure streak resets with it. Otherwise a watch
           -- re-enabled once would disable itself again on a single hiccup.
           failure_count = case when ${enabled} then 0 else failure_count end,
           updated_at = now()
     where user_id = ${userId} and id = ${watchId}
     returning id
  `) as { id: string }[];

  return rows.length > 0;
}

export async function deleteWatch(userId: string, watchId: string): Promise<boolean> {
  const rows = (await sql()`
    delete from reddit_watches
     where user_id = ${userId} and id = ${watchId}
     returning id
  `) as { id: string }[];

  return rows.length > 0;
}

/**
 * Watches whose interval has elapsed.
 *
 * The due check lives in SQL rather than in JS because the comparison must be
 * against the database's clock. A server whose time drifts would otherwise run
 * every watch on every tick, or none at all.
 */
export async function dueWatches(limit = 20): Promise<
  (RedditWatch & { userId: string })[]
> {
  const rows = (await sql()`
    select id, user_id, label, subreddits, topic, interval_minutes, enabled,
           last_run_at, last_status, last_error, failure_count
      from reddit_watches
     where enabled
       and (
         last_run_at is null
         or last_run_at < now() - make_interval(mins => interval_minutes)
       )
     order by last_run_at asc nulls first
     limit ${limit}
  `) as (Row & { user_id: string })[];

  return rows.map((row) => ({ ...toWatch(row), userId: row.user_id }));
}

export async function recordWatchRun(
  watchId: string,
  result: { status: string; error?: string | null }
): Promise<void> {
  const failed = Boolean(result.error);

  await sql()`
    update reddit_watches
       set last_run_at = now(),
           last_status = ${result.status},
           last_error = ${result.error ?? null},
           failure_count = case when ${failed} then failure_count + 1 else 0 end,
           -- Disable in the SAME statement that records the failure. Doing it
           -- as a second query would leave a window where a concurrent tick
           -- sees a watch that should already have stopped.
           enabled = case
             when ${failed} and failure_count + 1 >= ${FAILURE_LIMIT} then false
             else enabled
           end,
           updated_at = now()
     where id = ${watchId}
  `;
}

/**
 * One watch, scoped to its owner - for the manual "run now" route.
 *
 * The user id is part of the WHERE clause rather than checked afterwards, so
 * guessing another user's watch id returns nothing instead of their data.
 */
export async function getWatch(
  userId: string,
  watchId: string
): Promise<(RedditWatch & { userId: string }) | null> {
  const rows = (await sql()`
    select id, user_id, label, subreddits, topic, interval_minutes, enabled,
           last_run_at, last_status, last_error, failure_count
      from reddit_watches
     where user_id = ${userId} and id = ${watchId}
  `) as (Row & { user_id: string })[];

  const row = rows[0];
  return row ? { ...toWatch(row), userId: row.user_id } : null;
}
