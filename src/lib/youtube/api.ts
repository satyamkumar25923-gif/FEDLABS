import "server-only";

import { z } from "zod";

import {
  assertBudgetFor,
  QUOTA_COSTS,
  recordUsage,
  type TrackedEndpoint,
} from "./usage";

/**
 * YouTube Data API v3 client.
 *
 * Quota is the thing to design around, not rate limits: the free tier gives
 * 10,000 "units" a day, and calls are priced in units, not requests.
 *
 *   videos.list / channels.list  = 1 unit   (cheap: read what you asked for)
 *   search.list                  = 100 units (expensive: ranks the whole corpus)
 *
 * So 100 searches exhausts the entire day. Every function here uses the cheap
 * list endpoints with explicit ids or `chart=mostPopular`, and `search.list` is
 * deliberately NOT used. That is also why each call names only the `part`s it
 * needs - fewer parts is less data, and parts are what cost quota.
 */

const QUOTA_NOTE = "YouTube Data API free tier: 10,000 units/day.";

export class YouTubeApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly reason: string | null = null
  ) {
    super(message);
    this.name = "YouTubeApiError";
  }
}

function isTrackedEndpoint(name: string): name is TrackedEndpoint {
  return Object.hasOwn(QUOTA_COSTS, name);
}

async function call<T>(
  path: string,
  params: Record<string, string>,
  accessToken: string,
  schema: z.ZodType<T>
): Promise<T> {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string; errors?: { reason?: string }[] };
    } | null;
    const reason = body?.error?.errors?.[0]?.reason ?? null;

    if (reason === "quotaExceeded") {
      throw new YouTubeApiError(
        `Daily YouTube quota is used up. ${QUOTA_NOTE} It resets at midnight Pacific.`,
        response.status,
        reason
      );
    }

    throw new YouTubeApiError(
      body?.error?.message ?? `YouTube API returned ${response.status}`,
      response.status,
      reason
    );
  }

  // Record the quota spend. Deliberately only on a successful response:
  // Google's accounting on failures is not documented precisely, and over-
  // reporting spend would make the budget panel lie in the pessimistic
  // direction. Fire-and-forget - telemetry must not slow down or break the
  // call it measures.
  const endpoint = `${path}.list`;
  if (isTrackedEndpoint(endpoint)) void recordUsage(endpoint);

  // Validate rather than trust: this is a trust boundary, and a silently
  // changed response shape should fail loudly here, not render as NaN.
  return schema.parse(await response.json());
}

/* ------------------------------------------------------------------ channel */

const channelSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        snippet: z.object({
          title: z.string(),
          customUrl: z.string().optional(),
          publishedAt: z.string(),
          thumbnails: z
            .object({ medium: z.object({ url: z.string() }).optional() })
            .optional(),
        }),
        statistics: z.object({
          viewCount: z.string().optional(),
          subscriberCount: z.string().optional(),
          videoCount: z.string().optional(),
        }),
        contentDetails: z
          .object({
            relatedPlaylists: z.object({ uploads: z.string().optional() }),
          })
          .optional(),
      })
    )
    .optional(),
});

export type ChannelOverview = {
  id: string;
  title: string;
  customUrl: string | null;
  avatarUrl: string | null;
  createdAt: string;
  views: number;
  subscribers: number;
  videos: number;
  uploadsPlaylistId: string | null;
};

export async function fetchChannelOverview(
  accessToken: string
): Promise<ChannelOverview | null> {
  const data = await call(
    "channels",
    { part: "snippet,statistics,contentDetails", mine: "true" },
    accessToken,
    channelSchema
  );

  const item = data.items?.[0];
  if (!item) return null;

  return {
    id: item.id,
    title: item.snippet.title,
    customUrl: item.snippet.customUrl ?? null,
    avatarUrl: item.snippet.thumbnails?.medium?.url ?? null,
    createdAt: item.snippet.publishedAt,
    views: Number(item.statistics.viewCount ?? 0),
    subscribers: Number(item.statistics.subscriberCount ?? 0),
    videos: Number(item.statistics.videoCount ?? 0),
    uploadsPlaylistId:
      item.contentDetails?.relatedPlaylists.uploads ?? null,
  };
}

/* ------------------------------------------------------- the channel's videos */

const playlistItemsSchema = z.object({
  items: z
    .array(
      z.object({
        contentDetails: z.object({
          videoId: z.string(),
          videoPublishedAt: z.string().optional(),
        }),
      })
    )
    .optional(),
});

const videoListSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        snippet: z.object({
          title: z.string(),
          publishedAt: z.string(),
          channelTitle: z.string(),
          categoryId: z.string().optional(),
          tags: z.array(z.string()).optional(),
          thumbnails: z
            .object({ medium: z.object({ url: z.string() }).optional() })
            .optional(),
        }),
        statistics: z.object({
          viewCount: z.string().optional(),
          likeCount: z.string().optional(),
          commentCount: z.string().optional(),
        }),
        contentDetails: z
          .object({ duration: z.string().optional() })
          .optional(),
      })
    )
    .optional(),
});

export type VideoStat = {
  id: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string | null;
  views: number;
  likes: number;
  comments: number;
  /** Seconds. Parsed from ISO-8601 duration. */
  durationSeconds: number | null;
  categoryId: string | null;
  tags: string[];
};

/** ISO-8601 duration ("PT4M13S") -> seconds. Shorts are <= 60s. */
export function parseIsoDuration(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(raw);
  if (!m) return null;
  const [, d, h, min, s] = m;
  return (
    Number(d ?? 0) * 86400 +
    Number(h ?? 0) * 3600 +
    Number(min ?? 0) * 60 +
    Number(s ?? 0)
  );
}

function toVideoStats(
  data: z.infer<typeof videoListSchema>
): VideoStat[] {
  return (data.items ?? []).map((v) => ({
    id: v.id,
    title: v.snippet.title,
    channelTitle: v.snippet.channelTitle,
    publishedAt: v.snippet.publishedAt,
    thumbnailUrl: v.snippet.thumbnails?.medium?.url ?? null,
    views: Number(v.statistics.viewCount ?? 0),
    likes: Number(v.statistics.likeCount ?? 0),
    comments: Number(v.statistics.commentCount ?? 0),
    durationSeconds: parseIsoDuration(v.contentDetails?.duration),
    categoryId: v.snippet.categoryId ?? null,
    tags: v.snippet.tags ?? [],
  }));
}

/**
 * The channel's own recent uploads, with stats.
 *
 * Two cheap calls (1 unit each) instead of one search.list (100 units): read
 * the uploads playlist for ids, then batch-read those ids.
 */
export async function fetchRecentVideos(
  accessToken: string,
  uploadsPlaylistId: string,
  limit = 12
): Promise<VideoStat[]> {
  const playlist = await call(
    "playlistItems",
    {
      part: "contentDetails",
      playlistId: uploadsPlaylistId,
      maxResults: String(Math.min(limit, 50)),
    },
    accessToken,
    playlistItemsSchema
  );

  const ids = (playlist.items ?? []).map((i) => i.contentDetails.videoId);
  if (ids.length === 0) return [];

  const videos = await call(
    "videos",
    {
      part: "snippet,statistics,contentDetails",
      // Batched: one request for up to 50 ids, still 1 unit.
      id: ids.join(","),
    },
    accessToken,
    videoListSchema
  );

  return toVideoStats(videos);
}

/* ----------------------------------------------------------------- trending */

/**
 * What is actually trending on YouTube right now, for a region.
 *
 * `chart=mostPopular` costs 1 unit and is YouTube's own ranking - this is real
 * trend data, not a guess inferred from scraping. Region matters: trends are
 * local, and IN is a different board from US.
 */
export async function fetchTrending(
  accessToken: string,
  regionCode = "IN",
  limit = 20
): Promise<VideoStat[]> {
  const data = await call(
    "videos",
    {
      part: "snippet,statistics,contentDetails",
      chart: "mostPopular",
      regionCode,
      maxResults: String(Math.min(limit, 50)),
    },
    accessToken,
    videoListSchema
  );

  return toVideoStats(data);
}

const categoriesSchema = z.object({
  items: z
    .array(z.object({ id: z.string(), snippet: z.object({ title: z.string() }) }))
    .optional(),
});

export async function fetchCategoryNames(
  accessToken: string,
  regionCode = "IN"
): Promise<Map<string, string>> {
  const data = await call(
    "videoCategories",
    { part: "snippet", regionCode },
    accessToken,
    categoriesSchema
  );
  return new Map((data.items ?? []).map((c) => [c.id, c.snippet.title]));
}

/* --------------------------------------------------- topic-scoped search */

/**
 * Videos about a specific TOPIC, rather than whatever is on the general
 * trending board.
 *
 * Why this exists: the national trending board is dominated by music, gaming
 * and mass-market entertainment. For a founder audience it is noise - knowing
 * that a Bhojpuri song is trending tells an entrepreneur nothing. Topic search
 * answers the question they actually have: "what is working in MY domain?"
 *
 * COST WARNING, and the reason this is not used everywhere:
 *   search.list = 100 units. videos.list = 1 unit.
 * One topic refresh is ~101 units against a 10,000/day budget, so roughly 99
 * refreshes a day TOTAL. The trending board costs 2. That is why results are
 * cached and why the UI states the cost - an uncached topic picker would burn
 * the quota before lunch.
 *
 * search.list returns no statistics, so ids are batched into one videos.list
 * to get real view and like counts.
 */
const searchSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.object({ videoId: z.string().optional() }),
      })
    )
    .optional(),
});

export const TOPIC_SEARCH_QUOTA_COST = 101;

export async function fetchTopicVideos(
  accessToken: string,
  query: string,
  options: {
    regionCode?: string;
    limit?: number;
    /** Only consider videos published within this many days. */
    withinDays?: number;
  } = {}
): Promise<VideoStat[]> {
  const { regionCode = "IN", limit = 25, withinDays = 90 } = options;

  // Gate here rather than at each call site: a new caller inherits the
  // protection instead of having to remember it.
  await assertBudgetFor(TOPIC_SEARCH_QUOTA_COST);

  const publishedAfter = new Date(
    Date.now() - withinDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const found = await call(
    "search",
    {
      part: "id",
      q: query,
      type: "video",
      // viewCount, not relevance: we are asking what PERFORMED on this topic,
      // not what best matches the words. Relevance would rank a tiny video
      // with a perfect title above a hit that actually reached people.
      order: "viewCount",
      publishedAfter,
      regionCode,
      relevanceLanguage: "en",
      maxResults: String(Math.min(limit, 50)),
    },
    accessToken,
    searchSchema
  );

  const ids = (found.items ?? [])
    .map((i) => i.id.videoId)
    .filter((id): id is string => Boolean(id));

  if (ids.length === 0) return [];

  const videos = await call(
    "videos",
    { part: "snippet,statistics,contentDetails", id: ids.join(",") },
    accessToken,
    videoListSchema
  );

  return toVideoStats(videos);
}
