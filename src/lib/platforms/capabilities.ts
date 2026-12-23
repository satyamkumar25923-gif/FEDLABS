import type { PlatformId } from "@/types/connections";

/**
 * What each platform can actually give us, at the access tier we hold.
 *
 * This exists because the honest answer differs wildly per platform, and the
 * dashboard must not imply otherwise. Connecting six accounts does not mean
 * six sets of charts - YouTube hands over a full analytics API for free,
 * while LinkedIn hands over a name and nothing else unless you are a partner.
 *
 * Encoding it here, rather than discovering it at render time, means:
 *   - Analytics can say WHY a platform shows no numbers, in the platform's
 *     own terms, instead of rendering an empty chart that looks broken;
 *   - adding a platform forces an explicit answer to "what can this give us?"
 *     rather than letting it default to looking capable;
 *   - the Connections page and Analytics agree, because they read one source.
 *
 * `reason` is written for the user, not the developer: it should explain the
 * constraint and, where one exists, the path out of it.
 */

export type MetricAvailability =
  /** Real numbers, from a live API call. */
  | "available"
  /** The platform has no API for this at any tier. */
  | "no_api"
  /** An API exists, but behind payment. */
  | "paid_tier"
  /** An API exists, but behind the platform's app review / partner program. */
  | "gated"
  /** We could fetch it, but the user did not grant the scope. */
  | "needs_scope"
  /** Needs something the user must set up first, e.g. a Page. */
  | "needs_setup";

export type PlatformCapability = {
  /** Audience size: subscribers, followers, karma. */
  audience: MetricAvailability;
  /** Per-post performance for the connected account's OWN content. */
  ownContent: MetricAvailability;
  /** Reach / impressions. */
  reach: MetricAvailability;
  /** Discovering what is trending, beyond the account's own content. */
  trends: MetricAvailability;
  /** Publishing on the user's behalf. */
  publishing: MetricAvailability;
  /** Why the above is as it is - shown in the UI when something is missing. */
  reason: string;
  /** What the user could do to improve it, when anything can be done. */
  remedy: string | null;
};

export const CAPABILITIES: Record<PlatformId, PlatformCapability> = {
  youtube: {
    audience: "available",
    ownContent: "available",
    reach: "available",
    trends: "available",
    publishing: "gated",
    reason:
      "YouTube's Data API is the most generous of the six: channel statistics, per-video performance and a public trending chart, all on a free 10,000-unit daily quota.",
    remedy: null,
  },

  linkedin: {
    audience: "gated",
    ownContent: "gated",
    reach: "gated",
    trends: "no_api",
    publishing: "available",
    reason:
      "LinkedIn exposes no analytics to ordinary apps. Reading your own posts, follower counts or impressions requires the Community Management API, which is restricted to approved partners. Sign In with OpenID Connect returns your identity and nothing more. There is also no trends API of any kind.",
    remedy:
      "Posting works today with w_member_social. Analytics would require LinkedIn partner approval, which is not self-serve.",
  },

  reddit: {
    audience: "available",
    ownContent: "available",
    reach: "no_api",
    trends: "available",
    publishing: "available",
    reason:
      "Reddit's API is free and unusually open: karma, your own post and comment history, and per-subreddit hot listings that work as genuine trend data for a niche.",
    remedy: null,
  },

  x: {
    audience: "available",
    ownContent: "paid_tier",
    reach: "paid_tier",
    trends: "paid_tier",
    publishing: "paid_tier",
    reason:
      "X's free tier covers sign-in and your profile, but reading posts, metrics or trends requires a paid plan. The free tier also caps posting at a very low daily volume.",
    remedy:
      "A paid X API plan would unlock post metrics and trends. Nothing in the free tier does.",
  },

  facebook: {
    audience: "needs_setup",
    ownContent: "needs_setup",
    reach: "needs_setup",
    trends: "no_api",
    publishing: "needs_setup",
    reason:
      "Facebook reports on Pages, not personal profiles - Meta removed personal-profile access for third-party apps years ago. Page insights need a Page you administer plus the pages_read_engagement permission. Facebook has no trends API at all.",
    remedy:
      "Connect a Facebook Page you administer, and grant the Pages permissions, to see reach and engagement.",
  },

  instagram: {
    audience: "available",
    ownContent: "available",
    reach: "available",
    trends: "no_api",
    publishing: "gated",
    reason:
      "Instagram reports followers, media and insights for professional accounts. It has no trends API - there is no way to ask what is performing across Instagram, only how your own posts did.",
    remedy: null,
  },
};

/** Short label for a metric's availability, for badges. */
export const AVAILABILITY_LABEL: Record<MetricAvailability, string> = {
  available: "Available",
  no_api: "No API",
  paid_tier: "Paid tier",
  gated: "Needs approval",
  needs_scope: "Permission not granted",
  needs_setup: "Setup required",
};

/** True when we can show real numbers for this platform's own content. */
export function hasOwnAnalytics(platform: PlatformId): boolean {
  return CAPABILITIES[platform].ownContent === "available";
}

export function hasTrends(platform: PlatformId): boolean {
  return CAPABILITIES[platform].trends === "available";
}
