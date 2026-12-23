import { NextResponse } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import { getUsableAccessToken, ConnectionNeedsReauthError } from "@/lib/connections/tokens";
import { isDatabaseConfigured } from "@/lib/db/client";
import {
  fetchChannelOverview,
  fetchRecentVideos,
  YouTubeApiError,
} from "@/lib/youtube/api";
import { bucketOf, formatMix, median } from "@/lib/youtube/insights";

export const dynamic = "force-dynamic";

/** The connected channel's own performance - real numbers for their channel. */
export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ state: "not_configured" }, { headers: { "Cache-Control": "no-store" } });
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

    const accessToken = await getUsableAccessToken(userId, youtube.id);
    const channel = await fetchChannelOverview(accessToken);

    if (!channel) {
      return NextResponse.json({ state: "no_channel" }, { headers: { "Cache-Control": "no-store" } });
    }

    const videos = channel.uploadsPlaylistId
      ? await fetchRecentVideos(accessToken, channel.uploadsPlaylistId, 20)
      : [];

    // Oldest first, so the chart reads left-to-right as time moving forward.
    const timeline = [...videos].sort(
      (a, b) => new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime()
    );

    return NextResponse.json(
      {
        state: "ok",
        channel,
        formats: formatMix(videos),
        medianViews: median(videos.map((v) => v.views)),
        timeline: timeline.map((v) => ({
          id: v.id,
          title: v.title,
          publishedAt: v.publishedAt,
          views: v.views,
          likes: v.likes,
          comments: v.comments,
          format: bucketOf(v),
          thumbnailUrl: v.thumbnailUrl,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof ConnectionNeedsReauthError) {
      return NextResponse.json({ state: "needs_reauth" }, { headers: { "Cache-Control": "no-store" } });
    }
    if (error instanceof YouTubeApiError) {
      return NextResponse.json(
        { state: "api_error", reason: error.message, quotaExceeded: error.reason === "quotaExceeded" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[analytics:youtube]", error);
    return NextResponse.json({ state: "error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
