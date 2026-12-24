import "server-only";

import type { RedditPost } from "./api";

/**
 * Turns a pile of Reddit posts into a readable snapshot.
 *
 * The guiding rule here is the same one the YouTube insights module follows:
 * never present a computed number more confidently than the sample supports.
 * A median over 6 posts is not a trend, and saying so is more useful than
 * drawing a chart that looks authoritative.
 *
 * What Reddit gives that YouTube does not: the TEXT of what people wrote.
 * That is the whole reason Reddit is the richest trend signal of the six
 * platforms - you can read the actual complaint, not just a view count.
 */

export type RedditSnapshot = {
  /** Communities the sample was drawn from, with their share of it. */
  subreddits: { subreddit: string; posts: number; share: number }[];
  totals: {
    posts: number;
    score: number;
    comments: number;
  };
  medians: {
    score: number;
    comments: number;
  };
  /** Discussion intensity: comments per upvote. High means controversy. */
  engagementRatio: number | null;
  /** Share of posts that are text posts rather than links. */
  selfPostShare: number;
  /** Mean of upvote_ratio where Reddit reported it. */
  averageUpvoteRatio: number | null;
  /** When the oldest and newest post in the sample were made. */
  window: { from: string; to: string } | null;
  /** Posting activity by hour of day (UTC), 24 buckets. */
  postingHours: number[];
  /** Flairs in use, most common first. Tells you how a community self-sorts. */
  flairs: { flair: string; count: number }[];
};

export type Keyword = { term: string; count: number; posts: number };

/**
 * Words that carry no signal in a founder-subreddit context.
 *
 * This is deliberately longer than a generic English stop-word list. Reddit
 * posts are full of forum scaffolding ("edit", "tldr", "thanks in advance")
 * and startup-subreddit filler ("startup", "business", "idea") that would
 * otherwise top every keyword list and tell you nothing you did not know.
 */
const STOP_WORDS = new Set([
  // Grammatical
  "the", "and", "for", "that", "this", "with", "you", "your", "have", "has",
  "are", "was", "were", "but", "not", "can", "will", "would", "could", "should",
  "from", "they", "them", "their", "there", "then", "than", "what", "when",
  "who", "how", "why", "any", "all", "some", "more", "most", "much", "many",
  "just", "very", "really", "also", "been", "being", "its", "his", "her",
  "our", "out", "about", "into", "over", "only", "even", "like", "get", "got",
  "make", "made", "does", "did", "doing", "one", "two", "now", "new", "way",
  "want", "need", "know", "think", "see", "say", "said", "use", "using",
  "used", "work", "working", "time", "people", "thing", "things", "lot",
  "something", "anything", "everything", "nothing", "someone", "anyone",
  // Forum scaffolding
  "edit", "tldr", "tl", "dr", "update", "thanks", "advance", "post", "posted",
  "comment", "comments", "reddit", "sub", "subreddit", "op", "imo", "iirc",
  // Too generic in this corpus to be a finding
  "startup", "startups", "business", "idea", "ideas", "company", "founder",
  "founders", "product", "app", "saas", "build", "building", "built",
]);

/**
 * Keywords across a sample.
 *
 * Counts how often a term appears AND how many distinct posts it appears in.
 * The second number is the honest one: a single ranting post that says
 * "pricing" eleven times is not eleven signals, and ranking by raw frequency
 * would let one author dominate the list.
 */
export function topKeywords(posts: RedditPost[], limit = 20): Keyword[] {
  const totals = new Map<string, { count: number; posts: Set<string> }>();

  for (const post of posts) {
    const text = `${post.title} ${post.body}`.toLowerCase();
    const words = text.match(/[a-z][a-z'-]{2,}/g) ?? [];

    for (const raw of words) {
      const term = raw.replace(/['-]+$/, "");
      if (term.length < 4 || STOP_WORDS.has(term)) continue;

      const entry = totals.get(term) ?? { count: 0, posts: new Set<string>() };
      entry.count += 1;
      entry.posts.add(post.id);
      totals.set(term, entry);
    }
  }

  return [...totals.entries()]
    .map(([term, v]) => ({ term, count: v.count, posts: v.posts.size }))
    // Terms confined to a single post are noise, not a theme.
    .filter((k) => k.posts > 1)
    .sort((a, b) => b.posts - a.posts || b.count - a.count)
    .slice(0, limit);
}

/**
 * Phrases that signal an unmet need.
 *
 * This is the part that makes Reddit worth connecting. People state problems
 * in recognisable forms - "I wish there was", "is there a tool that", "tired
 * of" - and those sentences are where product ideas actually come from.
 *
 * Matching is intentionally literal rather than clever. A regex over known
 * phrasings is auditable and predictable; an LLM pass over every post would
 * cost money, vary run to run, and hide why something was surfaced.
 */
const PAIN_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: "wishes a tool existed", pattern: /\bi wish (?:there (?:was|were)|someone)\b/i },
  { label: "searching for a tool", pattern: /\bis there (?:a|any) (?:tool|app|service|way)\b/i },
  { label: "frustrated with status quo", pattern: /\b(?:tired of|sick of|fed up with|frustrated (?:with|by))\b/i },
  { label: "doing it manually", pattern: /\b(?:manually|by hand|spreadsheet)\b/i },
  { label: "would pay for it", pattern: /\b(?:would pay|happy to pay|shut up and take)\b/i },
  { label: "asking how to", pattern: /\bhow (?:do|did|can) (?:i|you|we)\b/i },
  { label: "takes too long", pattern: /\b(?:takes? (?:hours|forever|ages)|too (?:slow|tedious|time.consuming))\b/i },
  { label: "nothing works", pattern: /\b(?:no good|nothing works|can't find any|couldn't find any)\b/i },
];

export type PainSignal = {
  label: string;
  posts: {
    id: string;
    title: string;
    subreddit: string;
    permalink: string;
    score: number;
    comments: number;
    /** The sentence that matched, so the claim is checkable. */
    excerpt: string;
  }[];
};

export function findPainSignals(posts: RedditPost[], perLabel = 5): PainSignal[] {
  const found = new Map<string, PainSignal["posts"]>();

  for (const post of posts) {
    const text = `${post.title}. ${post.body}`;

    for (const { label, pattern } of PAIN_PATTERNS) {
      const match = pattern.exec(text);
      if (!match) continue;

      const list = found.get(label) ?? [];
      if (list.length >= perLabel) continue;

      list.push({
        id: post.id,
        title: post.title,
        subreddit: post.subreddit,
        permalink: post.permalink,
        score: post.score,
        comments: post.comments,
        excerpt: excerptAround(text, match.index),
      });
      found.set(label, list);
    }
  }

  return [...found.entries()]
    .map(([label, matched]) => ({ label, posts: matched }))
    .sort((a, b) => b.posts.length - a.posts.length);
}

/** A readable window around a match, cut on word boundaries. */
function excerptAround(text: string, index: number, radius = 110): string {
  const start = Math.max(0, index - 20);
  const end = Math.min(text.length, index + radius);
  const slice = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${slice}${end < text.length ? "…" : ""}`;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export function buildRedditSnapshot(posts: RedditPost[]): RedditSnapshot {
  const totalPosts = posts.length;

  const bySubreddit = new Map<string, number>();
  const byFlair = new Map<string, number>();
  const postingHours = Array.from({ length: 24 }, () => 0);

  let score = 0;
  let comments = 0;
  let selfPosts = 0;
  let ratioSum = 0;
  let ratioCount = 0;
  let oldest = Number.POSITIVE_INFINITY;
  let newest = 0;

  for (const post of posts) {
    bySubreddit.set(post.subreddit, (bySubreddit.get(post.subreddit) ?? 0) + 1);
    if (post.flair) byFlair.set(post.flair, (byFlair.get(post.flair) ?? 0) + 1);

    score += post.score;
    comments += post.comments;
    if (post.isSelfPost) selfPosts += 1;

    if (post.upvoteRatio !== null) {
      ratioSum += post.upvoteRatio;
      ratioCount += 1;
    }

    const ms = Date.parse(post.createdAt);
    if (Number.isFinite(ms)) {
      postingHours[new Date(ms).getUTCHours()] += 1;
      oldest = Math.min(oldest, ms);
      newest = Math.max(newest, ms);
    }
  }

  return {
    subreddits: [...bySubreddit.entries()]
      .map(([subreddit, count]) => ({
        subreddit,
        posts: count,
        share: totalPosts > 0 ? count / totalPosts : 0,
      }))
      .sort((a, b) => b.posts - a.posts),

    totals: { posts: totalPosts, score, comments },

    medians: {
      score: median(posts.map((p) => p.score)),
      comments: median(posts.map((p) => p.comments)),
    },

    // Guarded: a sample with no upvotes at all would divide by zero and
    // report Infinity, which renders as a confident-looking nonsense number.
    engagementRatio: score > 0 ? Number((comments / score).toFixed(3)) : null,

    selfPostShare: totalPosts > 0 ? selfPosts / totalPosts : 0,

    averageUpvoteRatio:
      ratioCount > 0 ? Number((ratioSum / ratioCount).toFixed(3)) : null,

    window:
      totalPosts > 0 && Number.isFinite(oldest)
        ? {
            from: new Date(oldest).toISOString(),
            to: new Date(newest).toISOString(),
          }
        : null,

    postingHours,

    flairs: [...byFlair.entries()]
      .map(([flair, count]) => ({ flair, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12),
  };
}

/**
 * Compares the connected account's posts against the community sample.
 *
 * Returns null when there is nothing honest to say - no posts of your own, or
 * a reference sample too small to compare against. An empty benchmark is more
 * useful than a fabricated "you are 40% below average".
 */
export type RedditBenchmark = {
  yourPosts: number;
  yourMedianScore: number;
  yourMedianComments: number;
  communityMedianScore: number;
  communityMedianComments: number;
  /** Your median score as a multiple of the community's. 1 means parity. */
  scoreIndex: number | null;
  basis: string;
};

export function buildRedditBenchmark(input: {
  yourPosts: RedditPost[];
  referencePosts: RedditPost[];
  basis: string;
}): RedditBenchmark | null {
  const { yourPosts, referencePosts, basis } = input;

  if (referencePosts.length < 5) return null;

  const communityScore = median(referencePosts.map((p) => p.score));
  const communityComments = median(referencePosts.map((p) => p.comments));

  const yourScore = median(yourPosts.map((p) => p.score));
  const yourComments = median(yourPosts.map((p) => p.comments));

  return {
    yourPosts: yourPosts.length,
    yourMedianScore: yourScore,
    yourMedianComments: yourComments,
    communityMedianScore: communityScore,
    communityMedianComments: communityComments,
    scoreIndex:
      yourPosts.length > 0 && communityScore > 0
        ? Number((yourScore / communityScore).toFixed(2))
        : null,
    basis,
  };
}

/* -------------------------------------------------------------------------
 * Sentiment
 * ---------------------------------------------------------------------- */

/**
 * Crude, deliberate, deterministic sentiment.
 *
 * Ported from the earlier standalone Reddit client because the idea is sound:
 * a founder scanning communities wants the ANGRY posts first, since a person
 * who is frustrated enough to write about it is a person with a problem worth
 * solving.
 *
 * Kept as keyword matching rather than an LLM call on purpose:
 *  - it is free, and runs over every post rather than a sampled few;
 *  - it gives the same answer twice, so a cached page does not disagree with a
 *    fresh one;
 *  - the reason a post was classified is inspectable, which matters when
 *    someone asks why their post was called "frustrated".
 *
 * It is not accurate sentiment analysis and is not presented as such. It is a
 * sort order.
 */
export type Sentiment = "frustrated" | "negative" | "neutral";

const FRUSTRATED = /\b(?:frustrat\w*|annoying|annoyed|hate|terrible|awful|nightmare|struggling|painful|ridiculous|useless)\b/i;
const NEGATIVE = /\b(?:can't|cannot|broken|fail\w*|problem\w*|issues?|difficult|hard to|confusing|stuck|waste)\b/i;

export function detectSentiment(text: string): Sentiment {
  if (FRUSTRATED.test(text)) return "frustrated";
  if (NEGATIVE.test(text)) return "negative";
  return "neutral";
}

/** Sentiment mix across a sample, for a one-glance read of a community's mood. */
export function sentimentBreakdown(
  posts: RedditPost[]
): { sentiment: Sentiment; posts: number; share: number }[] {
  const counts = new Map<Sentiment, number>([
    ["frustrated", 0],
    ["negative", 0],
    ["neutral", 0],
  ]);

  for (const post of posts) {
    const s = detectSentiment(`${post.title} ${post.body}`);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }

  const total = posts.length;
  return [...counts.entries()].map(([sentiment, count]) => ({
    sentiment,
    posts: count,
    share: total > 0 ? count / total : 0,
  }));
}
