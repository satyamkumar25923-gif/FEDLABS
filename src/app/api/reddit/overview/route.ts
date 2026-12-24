import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import {
  getUsableAccessToken,
  ConnectionNeedsReauthError,
} from "@/lib/connections/tokens";
import { isDatabaseConfigured } from "@/lib/db/client";
import {
  fetchKarmaBreakdown,
  fetchOwnPosts,
  fetchProfile,
  RedditApiError,
  type SubredditKarma,
} from "@/lib/reddit/api";
import { cacheKey, readCache, writeCache } from "@/lib/youtube/cache";

export const dynamic = "force-dynamic";

/**
 * The connected Reddit account at a glance: who it is, where its karma comes
 * from, and what it posted recently.
 *
 * This is the honest replacement for the prototype's "account" panel, which
 * asked for a Reddit password and kept it in localStorage. Here the user
 * signed in on Reddit's own site (OAuth) and we only ever hold a revocable
 * token, server side.
 *
 * Three calls, three scopes, and only `identity` is mandatory. Karma by
 * community needs `mysubreddits` and recent posts need `history`; both are
 * optional on our consent screen, so their absence returns empty lists plus
 * `missingScopes` rather than failing the whole panel.
 *
 * Cached for a few minutes in trend_cache. Karma does not move fast enough to
 * justify three Reddit calls every time someone opens the tab, and the cache
 * key includes the connection id so two accounts can never see each other's
 * numbers. `?refresh=1` skips the read (it still writes).
 */

type Overview = {
  profile: {
    name: string;
    iconUrl: string | null;
    totalKarma: number;
    linkKarma: number;
    commentKarma: number;
    /** Seconds since epoch, as Reddit reports it. */
    createdUtc: number;
    createdAt: string;
    profileUrl: string;
  };
  karmaBySubreddit: (SubredditKarma & { total: number })[];
  recentPosts: {
    id: string;
    title: string;
    subreddit: string;
    score: number;
    numComments: number;
    permalink: string;
    createdUtc: number;
    createdAt: string;
  }[];
  missingScopes: string[];
};

const CACHE_VERSION = 1;
const TTL_MINUTES = 5;

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { state: "not_configured", reason: "DATABASE_URL is not set." },
      { headers: noStore }
    );
  }

  const refresh = new URL(request.url).searchParams.get("refresh") === "1";

  try {
    const userId = getCurrentUserId();
    const connections = await listConnections(userId);
    const reddit = connections.find(
      (c) => c.platform === "reddit" && c.status === "connected"
    );

    if (!reddit) {
      return NextResponse.json({ state: "not_connected" }, { headers: noStore });
    }

    // Without identity there is no /me to read - nothing on this panel works.
    if (!reddit.grantedScopes.includes("identity")) {
      return NextResponse.json(
        {
          state: "needs_scope",
          missingScope: "identity",
          reason: "Reading your Reddit profile needs the identity permission, which was not granted.",
        },
        { headers: noStore }
      );
    }

    const key = cacheKey({ kind: "reddit-overview", v: CACHE_VERSION, conn: reddit.id });

    if (!refresh) {
      const cached = await readCache<Overview>(key);
      if (cached) {
        return NextResponse.json(
          { state: "ok", cached: true, fetchedAt: cached.fetchedAt, ...cached.payload },
          { headers: noStore }
        );
      }
    }

    const accessToken = await getUsableAccessToken(userId, reddit.id);

    const { profile } = await fetchProfile(accessToken);

    const missingScopes: string[] = [];

    // The optional reads run in parallel and fail independently: a hiccup on
    // the karma endpoint should not blank out the recent-posts list.
    const [karma, own] = await Promise.all([
      reddit.grantedScopes.includes("mysubreddits")
        ? fetchKarmaBreakdown(accessToken)
            .then((r) => r.karma)
            .catch((error) => {
              console.error("[api:reddit:overview] karma read failed", error);
              return [] as SubredditKarma[];
            })
        : (missingScopes.push("mysubreddits"), Promise.resolve([] as SubredditKarma[])),
      reddit.grantedScopes.includes("history")
        ? fetchOwnPosts(accessToken, profile.username, 25)
            .then((r) => r.posts)
            .catch((error) => {
              console.error("[api:reddit:overview] history read failed", error);
              return [];
            })
        : (missingScopes.push("history"), Promise.resolve([])),
    ]);

    const toUtc = (iso: string) => Math.floor(Date.parse(iso) / 1000);

    const payload: Overview = {
      profile: {
        name: profile.username,
        // /api/v1/me's icon field is not in our schema; the avatar captured at
        // connect time is the same image and is already stored.
        iconUrl: reddit.avatarUrl,
        totalKarma: profile.totalKarma,
        linkKarma: profile.linkKarma,
        commentKarma: profile.commentKarma,
        createdUtc: toUtc(profile.accountCreatedAt),
        createdAt: profile.accountCreatedAt,
        profileUrl: `https://www.reddit.com/user/${encodeURIComponent(profile.username)}`,
      },
      karmaBySubreddit: karma.slice(0, 10).map((k) => ({
        ...k,
        total: k.postKarma + k.commentKarma,
      })),
      recentPosts: own.slice(0, 10).map((p) => ({
        id: p.id,
        title: p.title,
        subreddit: p.subreddit,
        score: p.score,
        numComments: p.comments,
        permalink: p.permalink,
        createdUtc: toUtc(p.createdAt),
        createdAt: p.createdAt,
      })),
      missingScopes,
    };

    await writeCache(key, payload, TTL_MINUTES);

    return NextResponse.json(
      { state: "ok", cached: false, fetchedAt: new Date().toISOString(), ...payload },
      { headers: noStore }
    );
  } catch (error) {
    if (error instanceof ConnectionNeedsReauthError) {
      return NextResponse.json({ state: "needs_reauth" }, { headers: noStore });
    }

    if (error instanceof RedditApiError) {
      return NextResponse.json(
        {
          state: error.status === 429 ? "rate_limited" : "api_error",
          reason: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        },
        { headers: noStore }
      );
    }

    console.error("[api:reddit:overview]", error);
    return NextResponse.json({ state: "error" }, { status: 500, headers: noStore });
  }
}
