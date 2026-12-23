-- API quota telemetry.
--
-- The YouTube Data API bills in "units", not requests: videos.list costs 1,
-- search.list costs 100, against 10,000 per day. Without recording what we
-- spend, the first sign of trouble is every page breaking at once with
-- quotaExceeded. This makes consumption visible before it becomes an outage,
-- and it is real operational data that exists from day one.
create table if not exists api_usage (
  id          bigserial primary key,
  provider    text        not null,
  endpoint    text        not null,
  units       integer     not null,
  cache_hit   boolean     not null default false,
  occurred_at timestamptz not null default now()
);

create index if not exists api_usage_occurred on api_usage (provider, occurred_at desc);
