import type { Capability, PlatformId } from "@/types/connections";

/**
 * A single OAuth scope as the platform defines it, plus why we ask for it.
 * The `reason` is shown verbatim on the consent screen - users should always
 * be able to see what they are granting and why before they grant it.
 */
export type ScopeDefinition = {
  /** Exact scope string sent in the authorize URL. */
  scope: string;
  label: string;
  reason: string;
  /** Capabilities unlocked by this scope. */
  grants: Capability[];
  /** Required for the product to function at all. */
  required: boolean;
  /** Platform requires formal app review before granting this in production. */
  needsAppReview?: boolean;
};

export type PlatformDefinition = {
  id: PlatformId;
  name: string;
  /** Short line shown on the connect card. */
  blurb: string;
  /** Official brand colour. Used ONLY for the logo mark and card edge - never
   *  for backgrounds or buttons, so it can never be mistaken for our own CTA. */
  brandColor: string;
  scopes: ScopeDefinition[];
  /** Real integration notes - these drive the honest "availability" badges. */
  integration: {
    /** Does the platform issue refresh tokens to non-partner apps? */
    refreshTokens: "yes" | "no" | "partner_only";
    /** Typical access-token lifetime, human readable. */
    tokenLifetime: string;
    /** Can we read platform-wide trends via the official API? */
    trendAccess: "full" | "limited" | "paid" | "none";
    /** Anything that will block a real production launch. */
    caveat: string | null;
  };
};

/**
 * Platform registry.
 *
 * Scope strings here are the real ones - keeping them accurate now means the
 * simulated consent screen already matches what users will see in Step 2, and
 * the capability mapping does not have to be rewritten.
 */
export const PLATFORMS: Record<PlatformId, PlatformDefinition> = {
  reddit: {
    id: "reddit",
    name: "Reddit",
    blurb: "Richest trend signal. Free API, full subreddit read access.",
    brandColor: "#FF4500",
    scopes: [
      {
        scope: "identity",
        label: "Read your profile",
        reason: "Confirm which account you connected and show your handle.",
        grants: ["read_profile"],
        required: true,
      },
      {
        scope: "submit",
        label: "Post on your behalf",
        reason: "Publish and schedule posts you approve. Never posts silently.",
        grants: ["publish_posts", "schedule_posts"],
        required: false,
      },
      {
        scope: "read",
        label: "Read posts and comments",
        reason: "Analyse subreddit trends and surface relevant discussions.",
        grants: ["read_trends"],
        required: false,
      },
      {
        scope: "mysubreddits",
        label: "See your subreddits",
        reason: "Recommend communities where your audience already is.",
        grants: ["read_insights"],
        required: false,
      },
      {
        scope: "history",
        label: "Read your post history",
        reason: "Measure which of your posts performed and why.",
        grants: ["read_insights"],
        required: false,
      },
    ],
    integration: {
      refreshTokens: "yes",
      tokenLifetime: "1 hour (auto-refreshed)",
      trendAccess: "full",
      caveat:
        "Must send duration=permanent to receive a refresh token, and a descriptive User-Agent or requests are blocked.",
    },
  },

  x: {
    id: "x",
    name: "X",
    blurb: "Fast-moving signal. Connecting is free; reading data is paid.",
    brandColor: "#E7E9EA",
    scopes: [
      {
        scope: "users.read",
        label: "Read your profile",
        reason: "Confirm which account you connected and show your handle.",
        grants: ["read_profile"],
        required: true,
      },
      {
        scope: "tweet.read",
        label: "Read posts",
        reason: "Track how your posts perform and spot trending formats.",
        grants: ["read_insights", "read_trends"],
        required: true,
      },
      {
        scope: "tweet.write",
        label: "Post on your behalf",
        reason: "Publish and schedule posts you approve.",
        grants: ["publish_posts", "schedule_posts"],
        required: false,
      },
      {
        scope: "offline.access",
        label: "Stay connected",
        reason:
          "Keep the connection alive without asking you to sign in again every few hours.",
        grants: [],
        required: true,
      },
    ],
    integration: {
      refreshTokens: "yes",
      tokenLifetime: "2 hours (auto-refreshed)",
      trendAccess: "paid",
      caveat:
        "OAuth 2.0 requires PKCE. Reading timelines and search needs a paid API tier - the free tier is effectively write-only.",
    },
  },

  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    blurb: "Best for B2B founders. Most restrictive API of the four.",
    brandColor: "#0A66C2",
    scopes: [
      {
        scope: "openid",
        label: "Verify your identity",
        reason: "Sign-in handshake that confirms the account is yours.",
        grants: [],
        required: true,
      },
      {
        scope: "profile",
        label: "Read your basic profile",
        reason: "Show your name and photo on the connected account card.",
        grants: ["read_profile"],
        required: true,
      },
      {
        scope: "email",
        label: "Read your email address",
        reason: "Match this connection to your FED Labs account.",
        grants: [],
        required: true,
      },
      {
        scope: "w_member_social",
        label: "Post on your behalf",
        reason: "Publish and schedule posts you approve.",
        grants: ["publish_posts", "schedule_posts"],
        required: false,
      },
      {
        scope: "r_organization_social",
        label: "Read company page activity",
        reason: "Report on how your company page posts performed.",
        grants: ["read_insights"],
        required: false,
        needsAppReview: true,
      },
    ],
    integration: {
      refreshTokens: "partner_only",
      tokenLifetime: "~60 days",
      trendAccess: "none",
      caveat:
        "Refresh tokens are granted to approved partners only - everyone else must have the user fully re-authorize roughly every 60 days. No public trends or search API exists.",
    },
  },

  instagram: {
    id: "instagram",
    name: "Instagram",
    blurb: "Visual-first reach. Requires a Business or Creator account.",
    brandColor: "#E1306C",
    scopes: [
      {
        scope: "instagram_business_basic",
        label: "Read your profile",
        reason: "Confirm which account you connected and show your handle.",
        grants: ["read_profile"],
        required: true,
      },
      {
        scope: "instagram_business_content_publish",
        label: "Publish content",
        reason: "Publish and schedule posts you approve.",
        grants: ["publish_posts", "schedule_posts"],
        required: false,
        needsAppReview: true,
      },
      {
        scope: "instagram_business_manage_insights",
        label: "Read your insights",
        reason: "Report reach, engagement and best posting times.",
        grants: ["read_insights"],
        required: false,
        needsAppReview: true,
      },
      {
        scope: "instagram_business_manage_comments",
        label: "Manage comments",
        reason: "Surface and reply to comments from one inbox.",
        grants: ["manage_comments"],
        required: false,
        needsAppReview: true,
      },
    ],
    integration: {
      refreshTokens: "yes",
      tokenLifetime: "~60 days (refreshable)",
      trendAccess: "none",
      caveat:
        "Requires a Business or Creator account. Nearly every useful permission needs Meta app review before it works for users outside your own test accounts.",
    },
  },

  youtube: {
    id: "youtube",
    name: "YouTube",
    blurb: "Best free trend data of the four. 10,000 API units a day, no cost.",
    brandColor: "#FF0000",
    scopes: [
      {
        scope: "openid",
        label: "Verify your identity",
        reason: "Sign-in handshake that confirms the account is yours.",
        grants: [],
        required: true,
      },
      {
        // The canonical URL form, NOT the OIDC shorthand "profile".
        //
        // Google accepts "profile" on the authorize request but reports it
        // back in the token response as this full URL. Our granted-vs-required
        // check compares scope strings literally, so requesting the shorthand
        // made every connection look like it was missing a required scope and
        // land in "scope_insufficient" despite the user granting everything.
        // Requesting the same form the provider returns removes the mismatch
        // entirely, with no alias table to maintain.
        scope: "https://www.googleapis.com/auth/userinfo.profile",
        label: "Your name and picture",
        reason:
          "Labels the connected account. Needed to name it when the Google account has no YouTube channel yet.",
        grants: ["read_profile"],
        required: true,
      },
      {
        scope: "https://www.googleapis.com/auth/youtube.readonly",
        label: "Read your channel",
        reason:
          "Show your channel name and read what is trending so we can spot formats worth copying.",
        grants: ["read_profile", "read_trends"],
        required: true,
      },
      {
        scope: "https://www.googleapis.com/auth/yt-analytics.readonly",
        label: "Read your analytics",
        reason: "Measure which of your videos performed, and when your audience watches.",
        grants: ["read_insights"],
        required: false,
      },
      {
        scope: "https://www.googleapis.com/auth/youtube.force-ssl",
        label: "Manage videos and comments",
        reason: "Publish or schedule uploads you approve, and reply to comments from one inbox.",
        grants: ["publish_posts", "schedule_posts", "manage_comments"],
        required: false,
      },
    ],
    integration: {
      refreshTokens: "yes",
      tokenLifetime: "1 hour (auto-refreshed)",
      trendAccess: "full",
      caveat:
        "Needs access_type=offline AND prompt=consent to receive a refresh token - without both, Google issues one only on the very first authorization. YouTube scopes are 'sensitive', so an unverified app works only for test users you add to the consent screen (up to 100), which is fine for development.",
    },
  },

  facebook: {
    id: "facebook",
    name: "Facebook",
    blurb: "Pages only - Meta removed personal profile posting for apps.",
    brandColor: "#0866FF",
    scopes: [
      {
        scope: "public_profile",
        label: "Your name and picture",
        reason: "Labels the connected account.",
        grants: ["read_profile"],
        required: true,
      },
      {
        scope: "pages_show_list",
        label: "List your Pages",
        reason: "Lets you pick which Page to manage from this dashboard.",
        grants: ["read_profile"],
        required: true,
      },
      {
        scope: "pages_read_engagement",
        label: "Read Page engagement",
        reason: "Reads reactions, comments and reach so we can report what worked.",
        grants: ["read_insights"],
        required: false,
        needsAppReview: true,
      },
      {
        scope: "pages_manage_posts",
        label: "Publish to your Page",
        reason: "Publishes or schedules posts you approve.",
        grants: ["publish_posts", "schedule_posts"],
        required: false,
        needsAppReview: true,
      },
    ],
    integration: {
      refreshTokens: "no",
      tokenLifetime: "60 days (long-lived, exchanged once)",
      trendAccess: "none",
      caveat:
        "Facebook has NO trends API - there is no equivalent of YouTube's mostPopular chart, so Facebook contributes publishing and audience data, never trend discovery. Personal profile posting was removed for third-party apps years ago: an app can only manage Pages, so connecting gives you Pages, not your personal timeline. Most useful scopes are gated behind Meta App Review, though an app in Development mode works fully for its own admins and testers. Tokens are long-lived rather than refreshable: a short-lived token is exchanged once for a ~60 day token, after which the user must re-authorize.",
    },
  },
};

export const PLATFORM_ORDER: PlatformId[] = [
  "youtube",
  "facebook",
  "reddit",
  "x",
  "linkedin",
  "instagram",
];

/** Human labels for capabilities, used in the connection detail drawer. */
export const CAPABILITY_LABELS: Record<Capability, string> = {
  read_profile: "Read profile",
  publish_posts: "Publish posts",
  schedule_posts: "Schedule posts",
  read_insights: "Read insights",
  read_trends: "Read trends",
  manage_comments: "Manage comments",
};

/** Derive capabilities from granted scopes - never hardcode per platform. */
export function capabilitiesFor(
  platform: PlatformId,
  grantedScopes: string[]
): Capability[] {
  const granted = new Set(grantedScopes);
  const caps = new Set<Capability>();
  for (const def of PLATFORMS[platform].scopes) {
    if (granted.has(def.scope)) {
      def.grants.forEach((c) => caps.add(c));
    }
  }
  return [...caps];
}
