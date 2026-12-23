import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import {
  getUsableAccessToken,
  ConnectionNeedsReauthError,
} from "@/lib/connections/tokens";
import { isDatabaseConfigured } from "@/lib/db/client";
import {
  fetchCategoryNames,
  fetchChannelOverview,
  fetchRecentVideos,
  YouTubeApiError,
  type VideoStat,
} from "@/lib/youtube/api";
import { getTopicSample } from "@/lib/youtube/sample";
import { QuotaBudgetError } from "@/lib/youtube/usage";
import { buildBenchmark, type Benchmark } from "@/lib/youtube/benchmark";
import { cacheKey, readCache, writeCache } from "@/lib/youtube/cache";
import { buildTrendSnapshot, topTags, type TrendSnapshot } from "@/lib/youtube/insights";

export const dynamic = "force-dynamic";

/**
 * YouTube trend data, in one of two modes.
 *
 *   board  - the national trending chart. 2 quota units. Broad, and
 *            dominated by music and gaming, which is noise for a founder.
 *   topic  - videos about a specific subject. ~101 quota units, so results
 *            are cached and the cost is reported to the UI.
 *
 * The mode is always stated in the response, because "trending in India" and
 * "best performing videos about SaaS pricing" are different claims and must
 * never be presented as the same thing.
 */
type CachedTrends = {
  snapshot: TrendSnapshot;
  topVideos: {
    id: string;
    title: string;
    channelTitle: string;
    views: number;
    likes: number;
    durationSeconds: number | null;
    thumbnailUrl: string | null;
    publishedAt: string;
  }[];
  topicTags: { tag: string; count: number }[];
  benchmark: Benchmark;
};

/**
 * Bump when the cached payload's SHAPE changes.
 *
 * Without this, a deploy that adds a field keeps serving old rows that lack
 * it, and the page renders as if the feature were broken - which is exactly
 * what happened when topVideos and benchmark were added. The version is part
 * of the key, so old rows simply stop being found and expire on their own.
 */
const CACHE_VERSION = 2;

const BOARD_TTL_MINUTES = 30;
const TOPIC_TTL_MINUTES = 360;

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const region = (url.searchParams.get("region") ?? "IN").toUpperCase().slice(0, 2);
  const topicRaw = (url.searchParams.get("topic") ?? "").trim();
  const topic = topicRaw.slice(0, 120);
  const mode = topic ? "topic" : "board";

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { state: "not_configured", reason: "DATABASE_URL is not set." },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const userId = getCurrentUserId();
    const connections = await listConnections(userId);
    const youtube = connections.find(
      (c) => c.platform === "youtube" && c.status === "connected"
    );

    if (!youtube) {
      return NextResponse.json(
        { state: "not_connected" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const key = cacheKey({ kind: "trends", v: CACHE_VERSION, mode, region, topic });
    const cached = await readCache<CachedTrends>(key);

    if (cached) {
      return NextResponse.json(
        {
          state: "ok",
          mode,
          topic: topic || null,
          cached: true,
          fetchedAt: cached.fetchedAt,
          quotaCost: 0,
          ...cached.payload,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const accessToken = await getUsableAccessToken(userId, youtube.id);

    // One shared sample across Trends, ideas and recommendations - see
    // lib/youtube/sample.ts for why this is not fetched per feature.
    const sample = await getTopicSample(accessToken, { topic, region });
    const videos = sample.videos;
    const quotaCost = sample.quotaCost;

    // A niche or misspelled term ("fedkiit") returns nothing. Report that
    // plainly instead of rendering empty charts, and still cache the empty
    // result so retrying the same dead term does not spend another 100 units.
    if (videos.length === 0) {
      return NextResponse.json(
        {
          state: "no_results",
          mode,
          topic: topic || null,
          cached: sample.cached,
          quotaCost,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Below ~5 videos nothing computed from the sample is trustworthy, so the
    // page says so rather than drawing a confident-looking chart of noise.
    const thinSample = videos.length < 5;

    const categoryNames = await fetchCategoryNames(accessToken, region);
    const snapshot = buildTrendSnapshot(videos, categoryNames, region);

    // Benchmark the connected channel against this sample. Reading the
    // channel's own uploads costs 2 units; if it has none, the benchmark still
    // works and simply reports that nothing has been published yet.
    let ownVideos: VideoStat[] = [];
    try {
      const channel = await fetchChannelOverview(accessToken);
      if (channel?.uploadsPlaylistId) {
        ownVideos = await fetchRecentVideos(accessToken, channel.uploadsPlaylistId, 20);
      }
    } catch (error) {
      // A missing channel must not take the whole page down - the trend data
      // is public and useful on its own.
      console.error("[trends:youtube] own-channel read failed", error);
    }

    const payload: CachedTrends = {
      snapshot,
      topVideos: [...videos]
        .sort((a, b) => b.views - a.views)
        .slice(0, 10)
        .map((v) => ({
          id: v.id,
          title: v.title,
          channelTitle: v.channelTitle,
          views: v.views,
          likes: v.likes,
          durationSeconds: v.durationSeconds,
          thumbnailUrl: v.thumbnailUrl,
          publishedAt: v.publishedAt,
        })),
      topicTags: topTags(videos, 14),
      benchmark: buildBenchmark({
        yourVideos: ownVideos,
        referenceVideos: videos,
        basis:
          mode === "topic"
            ? `${videos.length} public videos about "${topic}" from the last 90 days, ranked by views (region ${region})`
            : `${videos.length} videos from YouTube's trending board for region ${region} - broad mass-market attention, not domain-specific`,
      }),
    };

    await writeCache(
      key,
      payload,
      mode === "topic" ? TOPIC_TTL_MINUTES : BOARD_TTL_MINUTES
    );

    return NextResponse.json(
      {
        state: "ok",
        mode,
        topic: topic || null,
        cached: false,
        fetchedAt: new Date().toISOString(),
        quotaCost,
        thinSample,
        ...payload,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof ConnectionNeedsReauthError) {
      return NextResponse.json(
        { state: "needs_reauth" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    if (error instanceof QuotaBudgetError) {
      return NextResponse.json(
        { state: "quota_reserved", reason: error.message },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    if (error instanceof YouTubeApiError) {
      return NextResponse.json(
        {
          state: "api_error",
          reason: error.message,
          quotaExceeded: error.reason === "quotaExceeded",
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    console.error("[trends:youtube]", error);
    return NextResponse.json(
      { state: "error" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
