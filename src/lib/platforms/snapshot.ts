import "server-only";

import { CAPABILITIES } from "./capabilities";
import type { Connection, PlatformId } from "@/types/connections";
import { getUsableAccessToken, ConnectionNeedsReauthError } from "@/lib/connections/tokens";
import {
  fetchChannelOverview,
  fetchRecentVideos,
  YouTubeApiError,
} from "@/lib/youtube/api";
import { median } from "@/lib/youtube/insights";

/**
 * One account's numbers, in a shape that is the same for every platform.
 *
 * The design problem: the six platforms disagree about everything. YouTube
 * counts subscribers and views, Reddit counts karma, LinkedIn counts nothing
 * it will tell us about. A dashboard that models this as "followers" across
 * the board either lies or silently shows zero.
 *
 * So a snapshot carries LABELLED metrics the platform itself defines, plus a
 * `state` that says why numbers are missing when they are. "No data" and "no
 * API" are different claims and are never collapsed.
 */

export type MetricValue = {
  key: string;
  label: string;
  value: number | null;
  /** Rendering hint. "count" is plain, "percent" appends %. */
  kind: "count" | "percent";
  note: string | null;
};

export type AccountSnapshot = {
  connectionId: string;
  platform: PlatformId;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isPrimary: boolean;
  /**
   * ok          - real numbers follow
   * no_analytics- the platform offers none at our tier (see reason)
   * needs_reauth- the stored token no longer works
   * error       - the call failed; reason says how
   */
  state: "ok" | "no_analytics" | "needs_reauth" | "error";
  reason: string | null;
  remedy: string | null;
  metrics: MetricValue[];
  /** Most recent own content, where the platform exposes it. */
  recent: {
    id: string;
    title: string;
    publishedAt: string;
    url: string | null;
    primaryMetric: number;
    primaryMetricLabel: string;
  }[];
};

/** YouTube: the one platform that gives us everything for free. */
async function youtubeSnapshot(
  userId: string,
  connection: Connection
): Promise<AccountSnapshot> {
  const base = describe(connection);

  const accessToken = await getUsableAccessToken(userId, connection.id);
  const channel = await fetchChannelOverview(accessToken);

  if (!channel) {
    return {
      ...base,
      state: "no_analytics",
      reason:
        "This Google account authorized successfully but has no YouTube channel, so there is nothing to report on.",
      remedy: "Create a channel on this account, then reconnect.",
      metrics: [],
      recent: [],
    };
  }

  const videos = channel.uploadsPlaylistId
    ? await fetchRecentVideos(accessToken, channel.uploadsPlaylistId, 20)
    : [];

  return {
    ...base,
    displayName: channel.title,
    avatarUrl: channel.avatarUrl ?? base.avatarUrl,
    state: "ok",
    reason: null,
    remedy: null,
    metrics: [
      { key: "subscribers", label: "Subscribers", value: channel.subscribers, kind: "count", note: null },
      { key: "views", label: "Lifetime views", value: channel.views, kind: "count", note: null },
      { key: "videos", label: "Videos published", value: channel.videos, kind: "count", note: null },
      {
        key: "median_views",
        label: "Median views / recent upload",
        value: videos.length ? median(videos.map((v) => v.views)) : null,
        kind: "count",
        // Median, not mean: one outlier video would otherwise define the
        // number and make a channel look healthier than it is.
        note: videos.length ? `across ${videos.length} recent uploads` : "no uploads yet",
      },
    ],
    recent: videos
      .slice(0, 5)
      .map((v) => ({
        id: v.id,
        title: v.title,
        publishedAt: v.publishedAt,
        url: `https://www.youtube.com/watch?v=${v.id}`,
        primaryMetric: v.views,
        primaryMetricLabel: "views",
      })),
  };
}

/**
 * X: audience only.
 *
 * The free tier genuinely does allow GET /2/users/me including public_metrics,
 * so follower count IS readable without paying. Reading POSTS is what costs
 * money. Reporting the half we can read beats reporting nothing and calling
 * the whole platform paywalled, which would be inaccurate.
 */
async function xSnapshot(
  userId: string,
  connection: Connection
): Promise<AccountSnapshot> {
  const base = describe(connection);
  const accessToken = await getUsableAccessToken(userId, connection.id);

  const response = await fetch(
    "https://api.x.com/2/users/me?user.fields=public_metrics,profile_image_url",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );

  if (!response.ok) {
    // 429 is the one to name specifically: the free tier's rate limits are
    // tight enough that this is an expected state, not a broken integration.
    const reason =
      response.status === 429
        ? "X's free tier rate limit is in effect. This clears on its own - no action needed."
        : `X returned ${response.status} when reading your profile.`;
    return { ...base, state: "error", reason, remedy: null, metrics: [], recent: [] };
  }

  const json = (await response.json()) as {
    data?: {
      public_metrics?: {
        followers_count?: number;
        following_count?: number;
        tweet_count?: number;
      };
    };
  };
  const m = json.data?.public_metrics;

  return {
    ...base,
    state: "ok",
    // Even reporting, X carries its limitation - otherwise the card implies
    // post-level data is coming and it never will on this tier.
    reason:
      "Audience only. Post metrics and trends need a paid X API plan; the free tier does not return them.",
    remedy: null,
    metrics: [
      {
        key: "followers",
        label: "Followers",
        value: m?.followers_count ?? null,
        kind: "count",
        note: null,
      },
      {
        key: "following",
        label: "Following",
        value: m?.following_count ?? null,
        kind: "count",
        note: null,
      },
      {
        key: "posts",
        label: "Posts published",
        value: m?.tweet_count ?? null,
        kind: "count",
        note: "lifetime count - per-post metrics need a paid plan",
      },
    ],
    recent: [],
  };
}

/** Shared fields, so every branch reports the account identically. */
function describe(connection: Connection) {
  return {
    connectionId: connection.id,
    platform: connection.platform,
    handle: connection.handle,
    displayName: connection.displayName,
    avatarUrl: connection.avatarUrl,
    isPrimary: connection.isPrimary,
  };
}

/**
 * A platform we can authenticate but not measure.
 *
 * This is the honest default rather than an error: LinkedIn working exactly
 * as designed still produces no analytics, and the user should be told that
 * in LinkedIn's terms rather than shown a failed chart.
 */
function capabilityLimited(connection: Connection): AccountSnapshot {
  const capability = CAPABILITIES[connection.platform];

  return {
    ...describe(connection),
    state: "no_analytics",
    reason: capability.reason,
    remedy: capability.remedy,
    metrics: [],
    recent: [],
  };
}

/**
 * Build a snapshot for one connection.
 *
 * Never throws: one platform being broken must not blank the whole page, so
 * failures are captured into the snapshot's own state.
 */
export async function buildAccountSnapshot(
  userId: string,
  connection: Connection
): Promise<AccountSnapshot> {
  const capability = CAPABILITIES[connection.platform];

  // A platform earns an API call if it can report EITHER its own content or
  // just an audience figure. X is the case that forced this distinction: it
  // cannot report posts without payment, but it will tell us the follower
  // count for free, and reporting that beats reporting nothing.
  const canReport =
    capability.ownContent === "available" || capability.audience === "available";

  if (!canReport) {
    return capabilityLimited(connection);
  }

  try {
    switch (connection.platform) {
      case "youtube":
        return await youtubeSnapshot(userId, connection);
      case "x":
        return await xSnapshot(userId, connection);
      default:
        // The capability table says this platform CAN report, but no fetcher
        // is written yet. Say that plainly rather than implying a platform
        // limitation that does not exist.
        return {
          ...describe(connection),
          state: "no_analytics",
          reason: `${connection.platform} analytics are not wired up in this build yet, though the platform does expose them.`,
          remedy: null,
          metrics: [],
          recent: [],
        };
    }
  } catch (error) {
    if (error instanceof ConnectionNeedsReauthError) {
      return {
        ...describe(connection),
        state: "needs_reauth",
        reason:
          "The stored credentials no longer work - usually because access was revoked on the platform.",
        remedy: "Reconnect this account from Connections.",
        metrics: [],
        recent: [],
      };
    }

    const reason =
      error instanceof YouTubeApiError
        ? error.message
        : "The platform could not be read. The details are in the server logs.";

    console.error(`[snapshot:${connection.platform}]`, error);

    return {
      ...describe(connection),
      state: "error",
      reason,
      remedy: null,
      metrics: [],
      recent: [],
    };
  }
}
