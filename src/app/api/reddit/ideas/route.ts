import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { buildStartupIdeas, type StartupIdea } from "@/lib/ai/reddit-ideas";
import { GeminiError, hasGeminiKey } from "@/lib/ai/gemini";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import {
  getUsableAccessToken,
  ConnectionNeedsReauthError,
} from "@/lib/connections/tokens";
import { isDatabaseConfigured } from "@/lib/db/client";
import { isSameOrigin } from "@/lib/http/same-origin";
import { normaliseSubreddits, RedditApiError, searchPosts } from "@/lib/reddit/api";
import { DEFAULT_SUBREDDITS, presetById } from "@/lib/reddit/communities";
import {
  findPainSignals,
  sentimentBreakdown,
  topKeywords,
} from "@/lib/reddit/insights";
import { cacheKey, readCache, writeCache } from "@/lib/youtube/cache";

export const dynamic = "force-dynamic";

/**
 * Startup ideas for a topic, from real Reddit posts.
 *
 * POST rather than GET because it can spend Gemini budget, and a GET can be
 * triggered by any page that embeds an <img> pointing here. Same-origin is
 * required for the same reason.
 *
 * Pipeline: search Reddit for the topic in the chosen communities → run the
 * deterministic analysis (pain signals, sentiment, keywords) → if a Gemini key
 * is configured, ask for up to 3 ideas that must cite the fetched posts.
 *
 * What this route will NOT do, unlike the prototype it replaces: fall back to
 * sample posts when Reddit fails, or produce template "ideas" when no AI is
 * configured. No key means `ideas: []` and `ai: "none"`, and the UI says so.
 */

const bodySchema = z.object({
  topic: z.string().trim().min(2).max(120),
  subreddits: z.array(z.string().min(1).max(50)).min(1).max(12).optional(),
  preset: z.string().max(40).optional(),
});

/** Below this, nothing computed from the sample is worth presenting. */
const THIN_SAMPLE = 5;

const CACHE_VERSION = 1;
const IDEAS_TTL_MINUTES = 60;

const noStore = { "Cache-Control": "no-store" };

type IdeasPayload = {
  topic: string;
  subreddits: string[];
  postsAnalysed: number;
  painSignals: ReturnType<typeof findPainSignals>;
  sentiment: ReturnType<typeof sentimentBreakdown>;
  keywords: ReturnType<typeof topKeywords>;
  ideas: StartupIdea[];
  ai: "gemini" | "none";
  /** Set when a key exists but the call failed, so the UI can say why. */
  aiError?: string;
};

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 }
    );
  }

  const { topic, subreddits: requested, preset } = parsed.data;

  const multi = normaliseSubreddits(
    requested ?? (preset ? (presetById(preset) ?? [...DEFAULT_SUBREDDITS]) : [...DEFAULT_SUBREDDITS])
  );
  if (!multi) {
    return NextResponse.json(
      { state: "bad_request", reason: "No valid subreddit names were given." },
      { status: 400, headers: noStore }
    );
  }
  const subList = multi.split("+");

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { state: "not_configured", reason: "DATABASE_URL is not set." },
      { headers: noStore }
    );
  }

  try {
    const userId = getCurrentUserId();
    const connections = await listConnections(userId);
    const reddit = connections.find(
      (c) => c.platform === "reddit" && c.status === "connected"
    );

    if (!reddit) {
      return NextResponse.json({ state: "not_connected" }, { headers: noStore });
    }

    if (!reddit.grantedScopes.includes("read")) {
      return NextResponse.json(
        {
          state: "needs_scope",
          missingScope: "read",
          reason:
            'Reading subreddit posts needs the "Read posts and comments" permission, which was not granted.',
        },
        { headers: noStore }
      );
    }

    const key = cacheKey({ kind: "reddit-ideas", v: CACHE_VERSION, topic, subs: multi });
    const cached = await readCache<IdeasPayload>(key);
    if (cached) {
      return NextResponse.json(
        { state: "ok", cached: true, fetchedAt: cached.fetchedAt, ...cached.payload },
        { headers: noStore }
      );
    }

    const accessToken = await getUsableAccessToken(userId, reddit.id);

    // A year rather than the Trends route's month: an unsolved problem is
    // still an opportunity six months later, and a wider window is what keeps
    // niche topics above the thin-sample line.
    const { posts } = await searchPosts(accessToken, {
      query: topic,
      subreddits: subList,
      sort: "relevance",
      time: "year",
      limit: 75,
    });

    const analysis = {
      topic,
      subreddits: subList,
      postsAnalysed: posts.length,
      painSignals: findPainSignals(posts, 5),
      sentiment: sentimentBreakdown(posts),
      keywords: topKeywords(posts, 20),
    };

    // Too few posts to see a pattern. Show what was found; do not ask a model
    // to extrapolate ideas from two posts.
    if (posts.length < THIN_SAMPLE) {
      return NextResponse.json(
        { state: "thin_sample", ...analysis, ideas: [], ai: "none" },
        { headers: noStore }
      );
    }

    let payload: IdeasPayload = { ...analysis, ideas: [], ai: "none" };

    if (await hasGeminiKey()) {
      try {
        const ideas = await buildStartupIdeas({
          topic,
          posts,
          painSignals: analysis.painSignals,
          keywords: analysis.keywords,
        });
        payload = { ...analysis, ideas, ai: "gemini" };
      } catch (error) {
        // The analysis is still worth showing. Report the AI failure beside it
        // instead of discarding real data over a model hiccup.
        const message =
          error instanceof GeminiError
            ? error.message
            : error instanceof z.ZodError
              ? "Gemini returned ideas in an unexpected shape."
              : "Idea generation failed.";
        if (!(error instanceof GeminiError) && !(error instanceof z.ZodError)) {
          console.error("[api:reddit:ideas] gemini", error);
        }
        payload = { ...analysis, ideas: [], ai: "none", aiError: message };
      }
    }

    // Only successful AI results are cached. Caching an "ai: none" answer would
    // keep showing "no AI configured" for an hour after a key is added.
    if (payload.ai === "gemini") {
      await writeCache(key, payload, IDEAS_TTL_MINUTES);
    }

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

    console.error("[api:reddit:ideas]", error);
    return NextResponse.json({ state: "error" }, { status: 500, headers: noStore });
  }
}
