import "server-only";

import { z } from "zod";

/**
 * Reddit API client.
 *
 * Reddit is the opposite of YouTube in the one way that shapes this file:
 * there is no quota budget to ration. The free API is genuinely free and
 * unusually open - subreddit listings, your own history, your karma. What it
 * has instead is RATE limiting, and three ways to get yourself blocked:
 *
 *  1. The host. Authenticated calls go to oauth.reddit.com. www.reddit.com
 *     answers the same paths unauthenticated and returns confusing 404s or
 *     silently different data. Using the wrong host is the classic mistake.
 *
 *  2. The User-Agent. Reddit blocks generic or missing agents with a bare 429
 *     or 403 and no explanation. Their documented format is
 *     <platform>:<app id>:<version> (by /u/<username>), which is exactly what
 *     OAUTH_USER_AGENT holds.
 *
 *  3. `raw_json=1`. Without it Reddit HTML-escapes text, so titles come back
 *     full of &amp; and &gt; and render wrongly. It costs nothing and is set
 *     on every call here.
 *
 * Rate limits are returned in headers on every response, so we read them
 * rather than guess - see RateLimit below.
 */

export class RedditApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    /** Set when Reddit says we are rate limited, so callers can back off. */
    public readonly retryAfterSeconds: number | null = null
  ) {
    super(message);
    this.name = "RedditApiError";
  }
}

/** What Reddit reports about our remaining budget, read from response headers. */
export type RateLimit = {
  remaining: number | null;
  resetSeconds: number | null;
  used: number | null;
};

function userAgent(): string {
  // Same value the OAuth adapter sends. Keeping them identical matters:
  // Reddit ties rate limiting to the agent string as well as the client id.
  return process.env.OAUTH_USER_AGENT ?? "web:fedlabs-unify:v0.1";
}

function readRateLimit(headers: Headers): RateLimit {
  const num = (name: string): number | null => {
    const raw = headers.get(name);
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  };

  return {
    remaining: num("x-ratelimit-remaining"),
    resetSeconds: num("x-ratelimit-reset"),
    used: num("x-ratelimit-used"),
  };
}

/**
 * One authenticated GET against oauth.reddit.com.
 *
 * Every response is validated with zod before it is used. This JSON crosses a
 * trust boundary - it is user-submitted content from a public forum - and
 * hand-written property access would happily read `undefined` into a field
 * the UI then renders.
 */
async function call<T>(
  path: string,
  params: Record<string, string>,
  accessToken: string,
  schema: z.ZodType<T>
): Promise<{ data: T; rateLimit: RateLimit }> {
  const url = new URL(`https://oauth.reddit.com${path}`);
  // Trap 3: unescaped text.
  url.searchParams.set("raw_json", "1");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      // Trap 2: Reddit blocks generic agents.
      "User-Agent": userAgent(),
    },
    cache: "no-store",
  });

  const rateLimit = readRateLimit(response.headers);

  if (!response.ok) {
    // 429 carries Retry-After; surface it so the caller can decide rather
    // than retrying blindly into a longer ban.
    const retryAfter = response.headers.get("retry-after");
    const detail = (await response.text().catch(() => "")).slice(0, 300);

    throw new RedditApiError(
      `Reddit API ${response.status} on ${path}${detail ? `: ${detail}` : ""}`,
      response.status,
      retryAfter ? Number(retryAfter) : null
    );
  }

  return { data: schema.parse(await response.json()), rateLimit };
}

/* -------------------------------------------------------------------------
 * Schemas
 * ---------------------------------------------------------------------- */

/**
 * A single post. Most fields are optional in practice even when the docs say
 * otherwise - deleted authors, removed bodies and crossposts all produce
 * partial objects, so defaults are supplied rather than letting parse throw
 * and lose the whole listing over one bad row.
 */
const postSchema = z.object({
  id: z.string(),
  title: z.string().default(""),
  selftext: z.string().default(""),
  subreddit: z.string().default(""),
  author: z.string().default("[deleted]"),
  permalink: z.string().default(""),
  url: z.string().default(""),
  ups: z.number().default(0),
  score: z.number().default(0),
  num_comments: z.number().default(0),
  upvote_ratio: z.number().nullable().default(null),
  created_utc: z.number().default(0),
  over_18: z.boolean().default(false),
  stickied: z.boolean().default(false),
  is_self: z.boolean().default(false),
  link_flair_text: z.string().nullable().default(null),
});

const listingSchema = z.object({
  data: z.object({
    after: z.string().nullable().default(null),
    children: z
      .array(z.object({ kind: z.string(), data: z.unknown() }))
      .default([]),
  }),
});

const karmaSchema = z.object({
  data: z
    .array(
      z.object({
        sr: z.string(),
        comment_karma: z.number().default(0),
        link_karma: z.number().default(0),
      })
    )
    .default([]),
});

const meSchema = z.object({
  name: z.string(),
  total_karma: z.number().default(0),
  link_karma: z.number().default(0),
  comment_karma: z.number().default(0),
  created_utc: z.number().default(0),
});

/* -------------------------------------------------------------------------
 * Public shapes
 * ---------------------------------------------------------------------- */

export type RedditPost = {
  id: string;
  title: string;
  body: string;
  subreddit: string;
  author: string;
  permalink: string;
  score: number;
  comments: number;
  upvoteRatio: number | null;
  createdAt: string;
  flair: string | null;
  isSelfPost: boolean;
  /** Moderator-pinned announcement, not organic activity. */
  stickied: boolean;
  nsfw: boolean;
};

export type RedditProfile = {
  username: string;
  totalKarma: number;
  linkKarma: number;
  commentKarma: number;
  accountCreatedAt: string;
};

export type SubredditKarma = {
  subreddit: string;
  postKarma: number;
  commentKarma: number;
};

/**
 * Normalises one listing child into our own shape.
 *
 * Returns null for rows that are structurally unusable, so a single malformed
 * post cannot take down a whole page of otherwise good data.
 */
function toPost(raw: unknown): RedditPost | null {
  const parsed = postSchema.safeParse(raw);
  if (!parsed.success) return null;

  const p = parsed.data;
  return {
    id: p.id,
    title: p.title,
    body: p.selftext,
    subreddit: p.subreddit,
    author: p.author,
    // permalink is relative; make it usable without every caller remembering.
    permalink: p.permalink ? `https://www.reddit.com${p.permalink}` : p.url,
    // `score` already accounts for downvotes; `ups` does not on all endpoints.
    score: p.score || p.ups,
    comments: p.num_comments,
    upvoteRatio: p.upvote_ratio,
    createdAt: new Date(p.created_utc * 1000).toISOString(),
    flair: p.link_flair_text,
    isSelfPost: p.is_self,
    stickied: p.stickied,
    nsfw: p.over_18,
  };
}

function toPosts(children: { kind: string; data: unknown }[]): RedditPost[] {
  return children
    .map((child) => toPost(child.data))
    .filter((p): p is RedditPost => p !== null);
}

/* -------------------------------------------------------------------------
 * Listings
 * ---------------------------------------------------------------------- */

export type SortMode = "hot" | "top" | "new" | "rising";
export type TimeWindow = "hour" | "day" | "week" | "month" | "year" | "all";

/**
 * Posts from one or more subreddits.
 *
 * Reddit accepts multireddits as `a+b+c`, which fetches several communities in
 * ONE request rather than one request each. That matters for rate limiting, so
 * callers pass a list and we join it rather than looping.
 *
 * Stickied posts are dropped: they are moderator announcements pinned
 * indefinitely, so they would dominate any "what is hot right now" reading
 * while telling you nothing about current activity.
 */
export async function fetchSubredditPosts(
  accessToken: string,
  options: {
    subreddits: string[];
    sort?: SortMode;
    time?: TimeWindow;
    limit?: number;
    /** Drop posts whose combined title+body is shorter than this. */
    minTextLength?: number;
    includeNsfw?: boolean;
  }
): Promise<{ posts: RedditPost[]; rateLimit: RateLimit }> {
  const {
    subreddits,
    sort = "hot",
    time = "week",
    limit = 50,
    minTextLength = 0,
    includeNsfw = false,
  } = options;

  const path = normaliseSubreddits(subreddits);
  if (!path) {
    throw new RedditApiError("No subreddits given.", 400);
  }

  const params: Record<string, string> = {
    limit: String(Math.min(Math.max(limit, 1), 100)),
  };
  // `t` is only meaningful for top; sending it elsewhere is harmless but noisy.
  if (sort === "top") params.t = time;

  const { data, rateLimit } = await call(
    `/r/${path}/${sort}`,
    params,
    accessToken,
    listingSchema
  );

  const posts = toPosts(data.data.children).filter((p) => {
    // Moderator announcements stay pinned for months, so they would dominate
    // any "what is active right now" reading while saying nothing about it.
    if (p.stickied) return false;
    if (!includeNsfw && p.nsfw) return false;
    if (minTextLength > 0) {
      const text = p.body || p.title;
      if (text.length < minTextLength) return false;
    }
    return true;
  });

  return { posts, rateLimit };
}

/**
 * Search Reddit for a topic.
 *
 * Unlike YouTube's search.list this is not expensive, so topic queries do not
 * need the same rationing. `restrict_sr` is deliberately off for a global
 * search and on when subreddits are supplied.
 */
export async function searchPosts(
  accessToken: string,
  options: {
    query: string;
    subreddits?: string[];
    sort?: "relevance" | "hot" | "top" | "new" | "comments";
    time?: TimeWindow;
    limit?: number;
  }
): Promise<{ posts: RedditPost[]; rateLimit: RateLimit }> {
  const { query, subreddits = [], sort = "relevance", time = "month", limit = 50 } = options;

  const trimmed = query.trim();
  if (!trimmed) throw new RedditApiError("Empty search query.", 400);

  const scope = normaliseSubreddits(subreddits);
  const path = scope ? `/r/${scope}/search` : "/search";

  const { data, rateLimit } = await call(
    path,
    {
      q: trimmed.slice(0, 512),
      sort,
      t: time,
      limit: String(Math.min(Math.max(limit, 1), 100)),
      ...(scope ? { restrict_sr: "true" } : {}),
      type: "link",
    },
    accessToken,
    listingSchema
  );

  return { posts: toPosts(data.data.children), rateLimit };
}

/* -------------------------------------------------------------------------
 * The connected account's own data
 * ---------------------------------------------------------------------- */

/** The connected account's profile and karma totals. Needs `identity`. */
export async function fetchProfile(
  accessToken: string
): Promise<{ profile: RedditProfile; rateLimit: RateLimit }> {
  const { data, rateLimit } = await call("/api/v1/me", {}, accessToken, meSchema);

  return {
    profile: {
      username: data.name,
      // Older accounts predate total_karma; derive it rather than show zero.
      totalKarma: data.total_karma || data.link_karma + data.comment_karma,
      linkKarma: data.link_karma,
      commentKarma: data.comment_karma,
      accountCreatedAt: new Date(data.created_utc * 1000).toISOString(),
    },
    rateLimit,
  };
}

/** Per-subreddit karma breakdown. Needs `mysubreddits`. */
export async function fetchKarmaBreakdown(
  accessToken: string
): Promise<{ karma: SubredditKarma[]; rateLimit: RateLimit }> {
  const { data, rateLimit } = await call(
    "/api/v1/me/karma",
    {},
    accessToken,
    karmaSchema
  );

  return {
    karma: data.data
      .map((row) => ({
        subreddit: row.sr,
        postKarma: row.link_karma,
        commentKarma: row.comment_karma,
      }))
      .sort((a, b) => b.postKarma + b.commentKarma - (a.postKarma + a.commentKarma)),
    rateLimit,
  };
}

/**
 * The connected account's own submissions. Needs `history`.
 *
 * Used to benchmark your posts against a community's, which is the only
 * comparison that tells a founder anything actionable.
 */
export async function fetchOwnPosts(
  accessToken: string,
  username: string,
  limit = 50
): Promise<{ posts: RedditPost[]; rateLimit: RateLimit }> {
  const clean = username.replace(/^u\//, "").trim();
  if (!clean) throw new RedditApiError("No username given.", 400);

  const { data, rateLimit } = await call(
    `/user/${encodeURIComponent(clean)}/submitted`,
    { limit: String(Math.min(Math.max(limit, 1), 100)), sort: "new" },
    accessToken,
    listingSchema
  );

  return { posts: toPosts(data.data.children), rateLimit };
}

/* -------------------------------------------------------------------------
 * Publishing
 * ---------------------------------------------------------------------- */

/**
 * Submit a self (text) post. Needs `submit`.
 *
 * Reddit answers 200 with an error INSIDE the body when a submission is
 * rejected - wrong flair, subreddit rules, rate limit, shadowban. Checking
 * only response.ok reports success for a post that was never created, so the
 * body's error array is inspected here.
 */
export async function submitPost(
  accessToken: string,
  options: { subreddit: string; title: string; body: string; flairId?: string }
): Promise<{ url: string | null; id: string | null }> {
  const { subreddit, title, body, flairId } = options;

  const form = new URLSearchParams({
    api_type: "json",
    kind: "self",
    sr: subreddit.replace(/^r\//, "").trim(),
    title: title.slice(0, 300),
    text: body,
  });
  if (flairId) form.set("flair_id", flairId);

  const response = await fetch("https://oauth.reddit.com/api/submit", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      "User-Agent": userAgent(),
    },
    body: form.toString(),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new RedditApiError(
      `Reddit rejected the submission (${response.status})${detail ? `: ${detail}` : ""}`,
      response.status
    );
  }

  const parsed = z
    .object({
      json: z
        .object({
          errors: z.array(z.array(z.string())).default([]),
          data: z
            .object({
              url: z.string().optional(),
              id: z.string().optional(),
            })
            .optional(),
        })
        .default({ errors: [] }),
    })
    .safeParse(await response.json());

  if (!parsed.success) {
    throw new RedditApiError("Reddit returned an unreadable submit response.", 502);
  }

  const errors = parsed.data.json.errors;
  if (errors.length > 0) {
    // Shape is [[CODE, human message, field], ...]. The middle item is the
    // readable one and is safe to show the user.
    const [first] = errors;
    throw new RedditApiError(
      `Reddit refused the post: ${first[1] ?? first[0] ?? "unknown reason"}`,
      422
    );
  }

  return {
    url: parsed.data.json.data?.url ?? null,
    id: parsed.data.json.data?.id ?? null,
  };
}

/* -------------------------------------------------------------------------
 * Helpers
 * ---------------------------------------------------------------------- */

/**
 * Turns ["r/SaaS", " startups "] into "SaaS+startups".
 *
 * Subreddit names are restricted to letters, digits and underscores, so
 * anything else is stripped rather than escaped - this value goes into a URL
 * path, where encoding a "+" would change its meaning from "and" to a literal.
 */
export function normaliseSubreddits(subreddits: string[]): string {
  return subreddits
    .flatMap((s) => s.split(/[+,\s]+/))
    .map((s) => s.replace(/^\/?r\//, "").replace(/[^A-Za-z0-9_]/g, ""))
    .filter(Boolean)
    .slice(0, 12)
    .join("+");
}
