import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import { getUsableAccessToken } from "@/lib/connections/tokens";
import { isDatabaseConfigured } from "@/lib/db/client";
import { GeminiError, hasGeminiKey } from "@/lib/ai/gemini";
import { buildRecommendations } from "@/lib/ai/recommendations";
import { fetchCategoryNames, YouTubeApiError } from "@/lib/youtube/api";
import { getTopicSample } from "@/lib/youtube/sample";
import { QuotaBudgetError } from "@/lib/youtube/usage";
import { cacheKey, readCache, writeCache } from "@/lib/youtube/cache";
import { buildTrendSnapshot, type TrendSnapshot } from "@/lib/youtube/insights";
import type { Recommendations } from "@/lib/ai/recommendations";

export const dynamic = "force-dynamic";

/**
 * AI posting guidance, grounded in a real trend snapshot.
 *
 * The model never runs on an empty prompt: if there is no snapshot there is
 * no recommendation, because advice with nothing behind it is exactly the
 * hollow AI feature this is meant to avoid.
 *
 * Cached alongside the snapshot it was derived from - the same data should
 * not be re-billed to the model on every page load.
 */
const TTL_MINUTES = 360;

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const region = (url.searchParams.get("region") ?? "IN").toUpperCase().slice(0, 2);
  const topic = (url.searchParams.get("topic") ?? "").trim().slice(0, 120);
  const audience =
    (url.searchParams.get("audience") ?? "").trim().slice(0, 200) ||
    "Student founders and early-stage entrepreneurs at a university entrepreneurship society";
  const mode = topic ? "topic" : "board";

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ state: "not_configured" }, { headers: { "Cache-Control": "no-store" } });
  }

  if (!(await hasGeminiKey())) {
    return NextResponse.json(
      { state: "no_api_key" },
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
      return NextResponse.json({ state: "not_connected" }, { headers: { "Cache-Control": "no-store" } });
    }

    const adviceKey = cacheKey({ kind: "advice", mode, region, topic, audience });
    const cachedAdvice = await readCache<Recommendations>(adviceKey);
    if (cachedAdvice) {
      return NextResponse.json(
        {
          state: "ok",
          cached: true,
          generatedAt: cachedAdvice.fetchedAt,
          mode,
          topic: topic || null,
          recommendations: cachedAdvice.payload,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Reuse the snapshot the Trends page already paid for where possible.
    const snapKey = cacheKey({ kind: "trends", mode, region, topic });
    let snapshot = (await readCache<TrendSnapshot>(snapKey))?.payload ?? null;

    if (!snapshot) {
      const accessToken = await getUsableAccessToken(userId, youtube.id);
      const { videos } = await getTopicSample(accessToken, { topic, region });
      const names = await fetchCategoryNames(accessToken, region);
      snapshot = buildTrendSnapshot(videos, names, region);
      await writeCache(snapKey, snapshot, mode === "topic" ? 1440 : 60);
    }

    if (snapshot.sampleSize === 0) {
      return NextResponse.json(
        { state: "no_data" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const recommendations = await buildRecommendations({
      snapshot,
      mode,
      topic: topic || null,
      audience,
    });

    await writeCache(adviceKey, recommendations, TTL_MINUTES);

    return NextResponse.json(
      {
        state: "ok",
        cached: false,
        generatedAt: new Date().toISOString(),
        mode,
        topic: topic || null,
        recommendations,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof GeminiError) {
      return NextResponse.json(
        { state: "ai_error", reason: error.message, retriable: error.retriable },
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
        { state: "api_error", reason: error.message, quotaExceeded: error.reason === "quotaExceeded" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[ai:recommendations]", error);
    return NextResponse.json(
      { state: "error" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
