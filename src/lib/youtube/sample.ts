import "server-only";

import { fetchTopicVideos, fetchTrending, type VideoStat } from "./api";
import { cacheKey, readCache, writeCache } from "./cache";

/**
 * The ONE place a topic sample is fetched.
 *
 * Why this module exists: Trends, the idea generator and the recommendation
 * engine all need "the videos that perform on topic X". When each fetched its
 * own, a single topic cost 202+ quota units instead of 101 - the same search
 * run twice under different cache keys, which is pure waste against a 10,000
 * unit daily budget.
 *
 * Everything now goes through getTopicSample, so a topic is fetched at most
 * once per TTL no matter how many features ask for it.
 *
 * TTLs are deliberately long. A topic's top videos over a 90-day window do not
 * meaningfully change within a day, so a 24-hour cache costs nothing in
 * accuracy and buys roughly 24x the number of topics that can be explored.
 */

/** Bump when VideoStat's shape changes, so stale rows stop being found. */
const SAMPLE_VERSION = 1;

const TOPIC_TTL_MINUTES = 1_440; // 24h - a 90-day ranking is stable within a day
const BOARD_TTL_MINUTES = 60; // the trending board does move, but not fast

export type TopicSample = {
  videos: VideoStat[];
  /** Units this particular call spent. 0 when served from cache. */
  quotaCost: number;
  cached: boolean;
  fetchedAt: string;
};

/**
 * In-flight de-duplication.
 *
 * Trends, ideas and recommendations all mount at once on the same page, so
 * three requests for the same uncached topic can arrive within milliseconds -
 * before any of them has written to the cache. Without this they would each
 * spend 100 units. Keyed promises collapse them into one fetch.
 *
 * Process-local, which is the right scope: it only needs to cover the window
 * between "request started" and "cache written".
 */
const inFlight = new Map<string, Promise<VideoStat[]>>();

export async function getTopicSample(
  accessToken: string,
  options: { topic: string; region: string; limit?: number }
): Promise<TopicSample> {
  const { topic, region, limit = 25 } = options;
  const isTopic = topic.trim().length > 0;

  const key = cacheKey({
    kind: "sample",
    v: SAMPLE_VERSION,
    region,
    topic: topic.trim(),
  });

  const cached = await readCache<VideoStat[]>(key);
  if (cached) {
    return {
      videos: cached.payload,
      quotaCost: 0,
      cached: true,
      fetchedAt: cached.fetchedAt,
    };
  }

  const pending = inFlight.get(key);
  if (pending) {
    // Someone else is already paying for this exact sample.
    return {
      videos: await pending,
      quotaCost: 0,
      cached: true,
      fetchedAt: new Date().toISOString(),
    };
  }

  const task = (async () => {
    const videos = isTopic
      ? await fetchTopicVideos(accessToken, topic, {
          regionCode: region,
          limit,
          withinDays: 90,
        })
      : await fetchTrending(accessToken, region, 30);

    await writeCache(key, videos, isTopic ? TOPIC_TTL_MINUTES : BOARD_TTL_MINUTES);
    return videos;
  })();

  inFlight.set(key, task);

  try {
    const videos = await task;
    return {
      videos,
      // search.list + the videos.list that hydrates its ids, or the board's 2.
      quotaCost: isTopic ? 101 : 2,
      cached: false,
      fetchedAt: new Date().toISOString(),
    };
  } finally {
    // Always clear, including on failure - a rejected promise left in the map
    // would make every later request for this topic fail forever.
    inFlight.delete(key);
  }
}
