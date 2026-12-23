-- Cache for expensive trend queries.
--
-- YouTube's search.list costs 100 quota units against a 10,000/day budget, so
-- an uncached topic picker would exhaust the day in under a hundred clicks -
-- and a user flipping between topics clicks a lot. Caching turns a repeated
-- look at the same topic into zero API cost.
--
-- Payload is ordinary analysis output (view counts, titles, tags): public
-- data from a public ranking, so it is NOT encrypted. Only secrets get the
-- secret box; encrypting everything would just make the data unreadable to
-- operators for no security gain.

create table if not exists trend_cache (
  cache_key   text primary key,
  payload     jsonb       not null,
  fetched_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create index if not exists trend_cache_expires on trend_cache (expires_at);
