-- Reddit automation: scheduled reading, and a queue for scheduled posting.
--
-- Two tables for two jobs that fail in very different ways.
--
-- Reading is safe to retry. If a scrape fails, nothing happened and running it
-- again costs one HTTP request. So reddit_watches holds configuration only and
-- the results land in the existing trend_cache.
--
-- POSTING IS NOT SAFE TO RETRY. A submit that times out may still have created
-- the post, and a blind retry puts a duplicate in a live community - which is
-- how accounts get shadowbanned and how people get banned from subreddits.
-- Everything about reddit_post_queue is shaped by that one fact: single-flight
-- claiming, an attempt counter, a recorded provider id, and a terminal failed
-- state that is never auto-retried.

-- ---------------------------------------------------------------------------
-- What to read, and how often
-- ---------------------------------------------------------------------------
create table if not exists reddit_watches (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references users (id) on delete cascade,

  label         text        not null,
  -- Stored as an array, not a joined string, so a watch can be edited without
  -- re-parsing. The API joins them with "+" for Reddit's multireddit syntax.
  subreddits    text[]      not null,
  -- Null means "board mode": whatever is hot. A value means topic search.
  topic         text,

  -- Minutes between runs. Enforced by the scheduler, not by a cron expression,
  -- so the cadence can be changed without a redeploy.
  interval_minutes integer  not null default 60
    constraint reddit_watches_interval_sane check (interval_minutes >= 15),

  enabled       boolean     not null default true,
  last_run_at   timestamptz,
  last_status   text,
  last_error    text,
  -- Counts consecutive failures. A watch that keeps failing is disabled rather
  -- than left hammering Reddit forever; see the scraper for the threshold.
  failure_count integer     not null default 0,

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  -- The same communities and topic twice is a configuration mistake, not a
  -- feature: it would double the request rate for identical data.
  unique (user_id, label)
);

create index if not exists reddit_watches_due
  on reddit_watches (enabled, last_run_at);

-- ---------------------------------------------------------------------------
-- What to post, and whether it actually went out
-- ---------------------------------------------------------------------------
create table if not exists reddit_post_queue (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references users (id) on delete cascade,
  -- Which connected account posts it. Deleting the connection cancels the
  -- queued posts rather than orphaning rows that can never be sent.
  connection_id uuid        not null references connections (id) on delete cascade,

  subreddit     text        not null,
  title         text        not null
    constraint reddit_post_queue_title_len check (char_length(title) between 1 and 300),
  body          text        not null default '',
  flair_id      text,

  -- When it becomes eligible. Past timestamps are fine and mean "next run".
  scheduled_for timestamptz not null default now(),

  --  queued     - waiting
  --  claimed    - a worker holds it right now
  --  posted     - confirmed created, provider_post_id is set
  --  failed     - terminal; a human must look. NEVER auto-retried.
  --  cancelled  - withdrawn before sending
  status        text        not null default 'queued'
    constraint reddit_post_queue_status check (
      status in ('queued', 'claimed', 'posted', 'failed', 'cancelled')
    ),

  -- Single-flight claim. A worker sets this when it takes the row; a stale
  -- lock (worker crashed mid-send) expires, but expiry alone does not requeue -
  -- see the worker, which requires a human decision after an in-flight crash.
  claimed_until timestamptz,
  attempts      integer     not null default 0,

  provider_post_id text,
  provider_url     text,
  last_error       text,

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  posted_at     timestamptz
);

create index if not exists reddit_post_queue_due
  on reddit_post_queue (status, scheduled_for);

-- One post per (account, subreddit, title). Reddit itself rejects identical
-- titles in quick succession, and this stops a double-submitted form from ever
-- reaching Reddit in the first place. Partial, so a cancelled or failed post
-- can be re-queued deliberately.
create unique index if not exists reddit_post_queue_no_dupes
  on reddit_post_queue (connection_id, subreddit, title)
  where status in ('queued', 'claimed', 'posted');

-- ---------------------------------------------------------------------------
-- Rate-limit ledger
-- ---------------------------------------------------------------------------
-- Reddit's posting limits are not published as numbers and vary with account
-- karma and age. Recording every send lets the worker enforce our own
-- conservative ceiling instead of discovering the real one by getting banned.
create table if not exists reddit_post_log (
  id            bigserial   primary key,
  connection_id uuid        not null references connections (id) on delete cascade,
  subreddit     text        not null,
  posted_at     timestamptz not null default now()
);

create index if not exists reddit_post_log_recent
  on reddit_post_log (connection_id, posted_at desc);
