import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import { getUsableAccessToken } from "@/lib/connections/tokens";
import { isDatabaseConfigured } from "@/lib/db/client";
import { GeminiError, hasGeminiKey } from "@/lib/ai/gemini";
import { buildContentIdeas, type ContentIdeas } from "@/lib/ai/ideas";
import { YouTubeApiError } from "@/lib/youtube/api";
import { cacheKey, readCache, writeCache } from "@/lib/youtube/cache";
import { getTopicSample } from "@/lib/youtube/sample";
import { QuotaBudgetError } from "@/lib/youtube/usage";
import { topTags } from "@/lib/youtube/insights";

export const dynamic = "force-dynamic";

/**
 * Concrete content ideas for a topic.
 *
 * Grounded in a live sample of what actually performs on that topic, so the
 * ideas reference real titles and real tags rather than being generic
 * content-marketing filler.
 *
 * Cached for 6 hours per topic: generation costs a Gemini call and the
 * underlying sample costs 101 YouTube quota units, and neither changes
 * meaningfully within a day.
 */
const TTL_MINUTES = 360;

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const region = (url.searchParams.get("region") ?? "IN").toUpperCase().slice(0, 2);
  const topic = (url.searchParams.get("topic") ?? "").trim().slice(0, 120);

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ state: "not_configured" }, { headers: { "Cache-Control": "no-store" } });
  }
  if (!(await hasGeminiKey())) {
    return NextResponse.json({ state: "no_api_key" }, { headers: { "Cache-Control": "no-store" } });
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

    const ideasKey = cacheKey({ kind: "ideas", region, topic });
    const cached = await readCache<ContentIdeas>(ideasKey);
    if (cached) {
      return NextResponse.json(
        {
          state: "ok",
          cached: true,
          generatedAt: cached.fetchedAt,
          topic: topic || null,
          ideas: cached.payload,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Shares Trends' sample, so opening both pages costs one search, not two.
    const accessToken = await getUsableAccessToken(userId, youtube.id);
    const { videos } = await getTopicSample(accessToken, { topic, region });

    if (videos.length === 0) {
      return NextResponse.json(
        { state: "no_results", topic: topic || null },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const ideas = await buildContentIdeas({
      topic: topic || `trending in ${region}`,
      videos,
      tags: topTags(videos, 12),
      regionCode: region,
    });

    await writeCache(ideasKey, ideas, TTL_MINUTES);

    return NextResponse.json(
      {
        state: "ok",
        cached: false,
        generatedAt: new Date().toISOString(),
        topic: topic || null,
        ideas,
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
    console.error("[ai:ideas]", error);
    return NextResponse.json({ state: "error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
