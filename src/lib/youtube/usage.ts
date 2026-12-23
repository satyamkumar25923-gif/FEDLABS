import "server-only";

import { isDatabaseConfigured, sql } from "@/lib/db/client";

/**
 * Records what each API call costs in YouTube quota units.
 *
 * The YouTube Data API bills in units, not requests, and the difference is
 * large: videos.list is 1, search.list is 100, against 10,000 a day. Without
 * recording spend the first symptom of trouble is every page failing at once
 * with quotaExceeded, usually mid-demo.
 *
 * Recording is best-effort and never throws: telemetry must not be able to
 * break the feature it measures.
 */
export const QUOTA_COSTS = {
  "videos.list": 1,
  "channels.list": 1,
  "playlistItems.list": 1,
  "videoCategories.list": 1,
  "search.list": 100,
} as const;

export type TrackedEndpoint = keyof typeof QUOTA_COSTS;

export const DAILY_QUOTA_UNITS = 10_000;

export async function recordUsage(
  endpoint: TrackedEndpoint,
  options: { provider?: string; cacheHit?: boolean } = {}
): Promise<void> {
  if (!isDatabaseConfigured()) return;

  const { provider = "youtube", cacheHit = false } = options;

  try {
    await sql()`
      insert into api_usage (provider, endpoint, units, cache_hit)
      values (${provider}, ${endpoint}, ${cacheHit ? 0 : QUOTA_COSTS[endpoint]}, ${cacheHit})
    `;
  } catch (error) {
    console.error("[usage] could not record", error);
  }
}

export type UsageSummary = {
  todayUnits: number;
  dailyLimit: number;
  callsToday: number;
  cacheHitsToday: number;
  /** Units the cache avoided spending today. The argument for caching. */
  unitsSavedToday: number;
  byEndpoint: { endpoint: string; calls: number; units: number }[];
  last7Days: { day: string; units: number }[];
};

export async function getUsageSummary(): Promise<UsageSummary | null> {
  if (!isDatabaseConfigured()) return null;

  try {
    // Quota resets at midnight PACIFIC, not local midnight or UTC. Using the
    // wrong boundary would show a reset that has not happened, which is
    // exactly the moment someone decides they have budget they do not have.
    const todayRows = (await sql()`
      select
        coalesce(sum(units), 0)::int                                   as units,
        count(*)::int                                                  as calls,
        coalesce(sum(case when cache_hit then 1 else 0 end), 0)::int   as cache_hits
      from api_usage
      where occurred_at >= date_trunc('day', now() at time zone 'America/Los_Angeles')
                           at time zone 'America/Los_Angeles'
    `) as { units: number; calls: number; cache_hits: number }[];

    const savedRows = (await sql()`
      select coalesce(sum(
        case endpoint
          when 'search.list' then 100
          else 1
        end), 0)::int as saved
      from api_usage
      where cache_hit
        and occurred_at >= date_trunc('day', now() at time zone 'America/Los_Angeles')
                           at time zone 'America/Los_Angeles'
    `) as { saved: number }[];

    const byEndpoint = (await sql()`
      select endpoint,
             count(*)::int            as calls,
             coalesce(sum(units),0)::int as units
        from api_usage
       where occurred_at >= now() - make_interval(days => 7)
       group by endpoint
       order by units desc
    `) as { endpoint: string; calls: number; units: number }[];

    const last7 = (await sql()`
      select to_char(date_trunc('day', occurred_at), 'Mon DD') as day,
             coalesce(sum(units),0)::int                       as units
        from api_usage
       where occurred_at >= now() - make_interval(days => 7)
       group by date_trunc('day', occurred_at)
       order by date_trunc('day', occurred_at) asc
    `) as { day: string; units: number }[];

    const today = todayRows[0] ?? { units: 0, calls: 0, cache_hits: 0 };

    return {
      todayUnits: today.units,
      dailyLimit: DAILY_QUOTA_UNITS,
      callsToday: today.calls,
      cacheHitsToday: today.cache_hits,
      unitsSavedToday: savedRows[0]?.saved ?? 0,
      byEndpoint,
      last7Days: last7,
    };
  } catch (error) {
    console.error("[usage] summary failed", error);
    return null;
  }
}

/* ------------------------------------------------------- budget guarding */

/**
 * Units held back so there is always quota left to demonstrate the product.
 *
 * The failure this prevents: someone clicks through eight topics while
 * exploring, each costing 101 units, and the live demo an hour later dies with
 * quotaExceeded. A reserve makes the expensive call refuse itself while cheap
 * calls and anything cached keep working, so the dashboard degrades instead of
 * going dark.
 */
export const QUOTA_RESERVE_UNITS = 2_000;

/** search.list is the only call expensive enough to need gating. */
export const EXPENSIVE_THRESHOLD_UNITS = 50;

export class QuotaBudgetError extends Error {
  constructor(
    readonly spentToday: number,
    readonly reserve: number
  ) {
    super(
      `Topic search is paused to protect the remaining daily quota. ${spentToday.toLocaleString()} of ${DAILY_QUOTA_UNITS.toLocaleString()} units are already used today, and the last ${reserve.toLocaleString()} are held back so cached pages and cheap requests keep working. Cached topics still load instantly, and the budget resets at midnight Pacific.`
    );
    this.name = "QuotaBudgetError";
  }
}

/** Units already spent today, or null when the DB is unavailable. */
export async function spentToday(): Promise<number | null> {
  if (!isDatabaseConfigured()) return null;

  try {
    const rows = (await sql()`
      select coalesce(sum(units), 0)::int as units
        from api_usage
       where occurred_at >= date_trunc('day', now() at time zone 'America/Los_Angeles')
                            at time zone 'America/Los_Angeles'
    `) as { units: number }[];
    return rows[0]?.units ?? 0;
  } catch (error) {
    console.error("[usage] spentToday failed", error);
    return null;
  }
}

/**
 * Throws before an expensive call if it would eat into the reserve.
 *
 * Fails OPEN when usage cannot be read: a telemetry outage must not take the
 * product offline, and the reserve is a safeguard rather than a billing
 * control.
 */
export async function assertBudgetFor(cost: number): Promise<void> {
  if (cost < EXPENSIVE_THRESHOLD_UNITS) return;

  const spent = await spentToday();
  if (spent === null) return;

  if (spent + cost > DAILY_QUOTA_UNITS - QUOTA_RESERVE_UNITS) {
    throw new QuotaBudgetError(spent, QUOTA_RESERVE_UNITS);
  }
}
