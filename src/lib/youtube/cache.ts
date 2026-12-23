import "server-only";

import { isDatabaseConfigured, sql } from "@/lib/db/client";

/**
 * Cache for expensive trend queries, keyed by exactly what was asked for.
 *
 * The key includes every input that changes the answer (topic, region,
 * window), so two different questions can never collide and serve each
 * other's data - a cache that returns the wrong region's trends is worse than
 * no cache, because it looks right.
 */
export function cacheKey(parts: Record<string, string | number>): string {
  return Object.entries(parts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${String(v).toLowerCase()}`)
    .join("&");
}

export async function readCache<T>(key: string): Promise<{
  payload: T;
  fetchedAt: string;
} | null> {
  if (!isDatabaseConfigured()) return null;

  try {
    const rows = (await sql()`
      select payload, fetched_at
        from trend_cache
       where cache_key = ${key}
         and expires_at > now()
    `) as { payload: T; fetched_at: string }[];

    return rows[0] ? { payload: rows[0].payload, fetchedAt: rows[0].fetched_at } : null;
  } catch (error) {
    // A cache failure must never break the page - fall through to a live call.
    console.error("[trend-cache] read failed", error);
    return null;
  }
}

export async function writeCache(
  key: string,
  payload: unknown,
  ttlMinutes: number
): Promise<void> {
  if (!isDatabaseConfigured()) return;

  try {
    await sql()`
      insert into trend_cache (cache_key, payload, fetched_at, expires_at)
      values (
        ${key},
        ${JSON.stringify(payload)}::jsonb,
        now(),
        now() + make_interval(mins => ${ttlMinutes})
      )
      on conflict (cache_key) do update
        set payload = excluded.payload,
            fetched_at = now(),
            expires_at = excluded.expires_at
    `;
  } catch (error) {
    console.error("[trend-cache] write failed", error);
  }
}
