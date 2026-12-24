/**
 * Client-side types and fetch helpers for the Reddit workspace.
 *
 * Client-safe by construction: no `server-only` imports, no secrets, nothing
 * but shapes and `fetch`. The types mirror what the routes under
 * /api/reddit/** and /api/trends/reddit actually return. They are duplicated
 * here rather than imported from src/lib/reddit/* because those modules are
 * marked server-only, and a type import that drags a server module into the
 * client graph is one refactor away from a build failure.
 */

/* ------------------------------------------------------------ communities */

/**
 * Mirror of SUBREDDIT_PRESETS in src/lib/reddit/communities.ts (server-only).
 * Only `id` is sent to the server, which resolves it against its own copy, so
 * a drift here changes what the chips SAY, never what is fetched.
 */
export const REDDIT_PRESETS: {
  id: string;
  label: string;
  description: string;
  subreddits: string[];
}[] = [
  {
    id: "founders",
    label: "Founders & startups",
    description: "General startup discussion - problems, launches, failures.",
    subreddits: ["startups", "Entrepreneur", "SaaS", "indiehackers", "smallbusiness"],
  },
  {
    id: "building",
    label: "Builders & indie hackers",
    description: "People shipping products solo or in small teams.",
    subreddits: ["indiehackers", "SideProject", "microsaas", "SaaS"],
  },
  {
    id: "marketing",
    label: "Marketing & growth",
    description: "Distribution, acquisition and what is actually working.",
    subreddits: ["marketing", "growthhacking", "DigitalMarketing", "SEO"],
  },
  {
    id: "india",
    label: "India startup scene",
    description: "Indian market, hiring and regulation.",
    subreddits: ["IndiaStartups", "india", "developersIndia", "IndianStreetBets"],
  },
  {
    id: "students",
    label: "Students & early career",
    description: "What students are struggling with.",
    subreddits: ["college", "cscareerquestions", "developersIndia", "GetStudying"],
  },
];

/** Same rules Reddit applies to subreddit names: 2-21 chars, letters/digits/_. */
export function cleanSubreddit(raw: string): string | null {
  const name = raw.trim().replace(/^\/?r\//i, "").replace(/\/$/, "");
  return /^[A-Za-z0-9_]{2,21}$/.test(name) ? name : null;
}

/**
 * A community selection is EITHER a preset id or an explicit list. Never
 * both: the trends route prefers `subreddits` when present, so sending both
 * would silently ignore the preset.
 */
export type CommunitySelection =
  | { kind: "preset"; presetId: string }
  | { kind: "custom"; subreddits: string[] };

export function subredditsOf(selection: CommunitySelection): string[] {
  if (selection.kind === "custom") return selection.subreddits;
  return REDDIT_PRESETS.find((p) => p.id === selection.presetId)?.subreddits ?? [];
}

export function trendsUrl(topic: string, selection: CommunitySelection): string {
  const params = new URLSearchParams({ topic });
  if (selection.kind === "custom" && selection.subreddits.length > 0) {
    params.set("subreddits", selection.subreddits.join(","));
  } else if (selection.kind === "preset") {
    params.set("preset", selection.presetId);
  }
  return `/api/trends/reddit?${params.toString()}`;
}

/* ------------------------------------------------- GET /api/trends/reddit */

export type RedditSentiment = "frustrated" | "negative" | "neutral";

export type RedditTopPost = {
  id: string;
  title: string;
  subreddit: string;
  author: string;
  permalink: string;
  score: number;
  comments: number;
  createdAt: string;
  flair: string | null;
  excerpt: string;
};

export type RedditKeyword = { term: string; count: number; posts: number };

export type RedditPainSignal = {
  label: string;
  posts: {
    id: string;
    title: string;
    subreddit: string;
    permalink: string;
    score: number;
    comments: number;
    excerpt: string;
  }[];
};

export type RedditSentimentShare = {
  sentiment: RedditSentiment;
  posts: number;
  share: number;
};

export type RedditSnapshot = {
  subreddits: { subreddit: string; posts: number; share: number }[];
  totals: { posts: number; score: number; comments: number };
  medians: { score: number; comments: number };
  engagementRatio: number | null;
  selfPostShare: number;
  averageUpvoteRatio: number | null;
  window: { from: string; to: string } | null;
  postingHours: number[];
  flairs: { flair: string; count: number }[];
};

export type RedditBenchmark = {
  yourPosts: number;
  yourMedianScore: number;
  yourMedianComments: number;
  communityMedianScore: number;
  communityMedianComments: number;
  scoreIndex: number | null;
  basis: string;
};

export type RedditTrendsOk = {
  state: "ok";
  mode: "topic";
  topic: string | null;
  cached: boolean;
  fetchedAt: string;
  thinSample?: boolean;
  rateLimit: { remaining: number | null; resetSeconds: number | null } | null;
  snapshot: RedditSnapshot;
  topPosts: RedditTopPost[];
  keywords: RedditKeyword[];
  painSignals: RedditPainSignal[];
  sentiment: RedditSentimentShare[];
  benchmark: RedditBenchmark | null;
  subreddits: string[];
};

/**
 * Every state the trends route can answer with, plus the client-only
 * `loading` and `error` (non-2xx or network failure, via useApiResource).
 */
export type RedditTrendsResponse =
  | RedditTrendsOk
  | { state: "loading" }
  | { state: "error"; reason?: string }
  | { state: "awaiting_topic"; reason: string; suggestedSubreddits: string[] }
  | { state: "bad_request"; reason: string }
  | { state: "not_configured"; reason: string }
  | { state: "not_connected" }
  | { state: "needs_reauth" }
  | { state: "needs_scope"; missingScope: string; reason: string }
  | {
      state: "no_results";
      topic: string | null;
      subreddits: string[];
      cached: boolean;
    }
  | { state: "rate_limited"; reason: string; retryAfterSeconds: number | null }
  | { state: "api_error"; reason: string; retryAfterSeconds: number | null };

/* -------------------------------------------------- POST /api/reddit/ideas */

export type RedditIdea = {
  title: string;
  problem: string;
  solution: string;
  audience: string;
  evidence: {
    postId: string;
    permalink: string;
    title?: string;
    subreddit?: string;
    excerpt: string;
  }[];
  confidence: "low" | "medium" | "high";
};

export type RedditIdeasResponse = {
  state:
    | "ok"
    | "thin_sample"
    | "not_configured"
    | "not_connected"
    | "needs_scope"
    | "needs_reauth"
    | "rate_limited"
    | "api_error"
    | "bad_request"
    | "error";
  cached?: boolean;
  fetchedAt?: string;
  topic?: string;
  subreddits?: string[];
  postsAnalysed?: number;
  painSignals?: RedditPainSignal[];
  sentiment?: RedditSentimentShare[];
  keywords?: RedditKeyword[];
  ideas?: RedditIdea[];
  ai?: "gemini" | "none";
  /** Set when an AI key exists but the call failed; analysis is still returned. */
  aiError?: string;
  reason?: string;
  missingScope?: string;
  retryAfterSeconds?: number | null;
};

/* ----------------------------------------------- /api/reddit/watches (+run) */

/** Mirror of FAILURE_LIMIT in src/lib/reddit/watches.ts. */
export const WATCH_FAILURE_LIMIT = 5;

export type RedditWatch = {
  id: string;
  label: string;
  subreddits: string[];
  topic: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  failureCount: number;
};

/**
 * The watches route returns `{ watches, databaseReady }` with no `state`.
 * `state` here is supplied by useApiResource's fallback ("loading") or its
 * failure path ("error"); a successful response simply leaves it undefined.
 */
export type WatchesResource = {
  /** Typed as string for useApiResource; undefined at runtime on success. */
  state: string;
  watches: RedditWatch[];
  databaseReady: boolean;
};

export type WatchRunResponse =
  | {
      ok: true;
      status: "ok" | "no_results";
      postsSeen: number;
      topic: string;
      subreddits: string[];
    }
  | {
      ok: false;
      state:
        | "not_configured"
        | "not_found"
        | "not_connected"
        | "needs_scope"
        | "no_topic"
        | "needs_reauth"
        | "rate_limited"
        | "api_error"
        | "error";
      reason?: string;
      topic?: string;
      subreddits?: string[];
      retryAfterSeconds?: number | null;
      missingScope?: string;
    };

/* -------------------------------------------- /api/reddit/queue (+run) */

export type RedditRateLimits = {
  minMinutesBetweenPosts: number;
  minMinutesPerSubreddit: number;
  maxPerDay: number;
};

/** Mirror of RATE_LIMITS in src/lib/reddit/queue.ts, for preview copy. */
export const DEFAULT_RATE_LIMITS: RedditRateLimits = {
  minMinutesBetweenPosts: 10,
  minMinutesPerSubreddit: 180,
  maxPerDay: 10,
};

export type QueuedPost = {
  id: string;
  connectionId: string;
  subreddit: string;
  title: string;
  body: string;
  flairId: string | null;
  scheduledFor: string;
  status: "queued" | "claimed" | "posted" | "failed" | "cancelled";
  attempts: number;
  providerUrl: string | null;
  lastError: string | null;
  createdAt: string;
  postedAt: string | null;
};

/** As WatchesResource: the route sends no `state`. */
export type QueueResource = {
  /** Typed as string for useApiResource; undefined at runtime on success. */
  state: string;
  queue: QueuedPost[];
  stuck: QueuedPost[];
  databaseReady: boolean;
  limits: RedditRateLimits;
};

export type QueueRunResponse =
  | { ok: true; outcome: "nothing_due" }
  | { ok: true; outcome: "posted"; post: QueuedPost }
  | {
      ok: true;
      outcome: "rate_limited";
      post: QueuedPost;
      waitMinutes: number | null;
      reason: string;
    }
  /** Token unreadable: nothing was sent and the post went back in the queue. */
  | { ok: true; outcome: "deferred"; post: QueuedPost; reason: string }
  | {
      ok: false;
      outcome: "failed";
      post: QueuedPost;
      state: "needs_reauth" | "api_error" | "not_configured";
      reason: string;
    };

export type SubmitResponse = { ok: true; url: string | null; id: string | null };

/* ------------------------------------------------ GET /api/reddit/overview */

export type RedditOverviewOk = {
  state: "ok";
  cached: boolean;
  fetchedAt: string;
  profile: {
    name: string;
    iconUrl: string | null;
    totalKarma: number;
    linkKarma: number;
    commentKarma: number;
    createdUtc: number;
    createdAt: string;
    profileUrl: string;
  };
  karmaBySubreddit: {
    subreddit: string;
    postKarma: number;
    commentKarma: number;
    total: number;
  }[];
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

export type RedditOverview =
  | RedditOverviewOk
  | {
      state:
        | "loading"
        | "error"
        | "not_configured"
        | "not_connected"
        | "needs_scope"
        | "needs_reauth"
        | "rate_limited"
        | "api_error";
      reason?: string;
      missingScope?: string;
      retryAfterSeconds?: number | null;
    };

/* ---------------------------------------------------------- fetch helper */

export type SendResult<T> = {
  ok: boolean;
  status: number;
  data: T | null;
  /** Human-readable failure, taken from the route's `error`/`reason` when present. */
  error: string | null;
};

/**
 * JSON request for mutations. Never throws: network failures come back as
 * status 0 so every caller renders a message instead of an unhandled reject.
 */
export async function sendJson<T>(
  method: "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown
): Promise<SendResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "Could not reach the server. Check that the app is running.",
    };
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (response.ok) return { ok: true, status: response.status, data: data as T, error: null };

  const record = (data ?? {}) as { error?: unknown; reason?: unknown };
  const message =
    typeof record.error === "string"
      ? record.error
      : typeof record.reason === "string"
        ? record.reason
        : response.status === 404
          ? "This feature's server endpoint is not available yet."
          : `The server answered ${response.status}.`;

  return { ok: false, status: response.status, data: data as T, error: message };
}

/* ------------------------------------------------------------ formatting */

export function compactNumber(n: number): string {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

/** Reddit permalinks may arrive relative ("/r/x/comments/...") or absolute. */
export function absolutePermalink(link: string): string {
  if (!link) return "https://www.reddit.com";
  return link.startsWith("/") ? `https://www.reddit.com${link}` : link;
}

/**
 * Same keyword heuristic the server uses for its sentiment breakdown
 * (src/lib/reddit/insights.ts detectSentiment), applied per post so each row
 * can carry a tag. A sort order, not real sentiment analysis.
 */
const FRUSTRATED =
  /\b(?:frustrat\w*|annoying|annoyed|hate|terrible|awful|nightmare|struggling|painful|ridiculous|useless)\b/i;
const NEGATIVE =
  /\b(?:can't|cannot|broken|fail\w*|problem\w*|issues?|difficult|hard to|confusing|stuck|waste)\b/i;

export function detectSentiment(text: string): RedditSentiment {
  if (FRUSTRATED.test(text)) return "frustrated";
  if (NEGATIVE.test(text)) return "negative";
  return "neutral";
}

export const SENTIMENT_META: Record<
  RedditSentiment,
  { label: string; color: string }
> = {
  frustrated: { label: "Frustrated", color: "var(--status-danger)" },
  negative: { label: "Negative", color: "var(--status-warn)" },
  neutral: { label: "Neutral", color: "var(--status-idle)" },
};

export function intervalLabel(minutes: number): string {
  if (minutes < 60) return `every ${minutes} min`;
  if (minutes % 1440 === 0) {
    const d = minutes / 1440;
    return d === 1 ? "daily" : `every ${d} days`;
  }
  if (minutes % 60 === 0) {
    const h = minutes / 60;
    return h === 1 ? "hourly" : `every ${h} hr`;
  }
  return `every ${minutes} min`;
}

/** Build a watch label within the route's 80-char limit. */
export function watchLabel(topic: string, subreddits: string[]): string {
  const subs = subreddits.map((s) => `r/${s}`).join(", ");
  const label = `${topic} in ${subs}`;
  return label.length <= 80 ? label : `${label.slice(0, 77)}...`;
}

/** What the Compose tab is prefilled with when another tab hands off. */
export type ComposeDraft = {
  subreddit: string;
  title: string;
  body: string;
};
