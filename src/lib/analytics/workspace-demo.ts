import type { PlatformId } from "@/types/connections";

/**
 * Sample data for a MULTI-PLATFORM, MULTI-ACCOUNT workspace.
 *
 * The product is not a YouTube dashboard - it is one view over every account a
 * society runs. Only YouTube is wired up so far, and the one connected channel
 * is empty, so there is no way to see or evaluate the multi-account layout
 * against real data. This provides a workspace to render it against.
 *
 * Same four rules as the single-channel sample (see demo.ts): off by default,
 * labelled while on, never a stand-in for a failed request, and deterministic
 * so the numbers can be discussed and screenshotted.
 *
 * The NUMBERS encode real platform behaviour rather than random noise, so the
 * layout is tested against the shape of data it will actually meet:
 *   - Instagram and YouTube Shorts reach far more people than they convert;
 *   - LinkedIn reaches fewer but engages much harder, especially B2B;
 *   - X has high post volume and low per-post reach;
 *   - Facebook organic Page reach is poor, which is the known reality.
 * A layout that only looks right on uniform data is not finished.
 */

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type DemoAccount = {
  id: string;
  platform: PlatformId;
  handle: string;
  displayName: string;
  /** Followers, subscribers, members - whatever the platform calls them. */
  audience: number;
  audienceLabel: string;
  /** People reached in the last 30 days. */
  reach: number;
  /** Interactions in the last 30 days. */
  engagements: number;
  posts30d: number;
  /** Engagements per 100 reached. The only metric comparable across platforms. */
  engagementRate: number;
  /** Day-by-day reach for the last 30 days, oldest first. */
  reachSeries: number[];
  bestPost: { title: string; reach: number; engagements: number };
};

export type DemoWorkspace = {
  demo: true;
  accounts: DemoAccount[];
  totals: {
    audience: number;
    reach: number;
    engagements: number;
    posts30d: number;
    engagementRate: number;
  };
};

type Profile = {
  platform: PlatformId;
  handle: string;
  displayName: string;
  audience: number;
  audienceLabel: string;
  /** Reach as a multiple of audience over 30 days. */
  reachFactor: number;
  /** Engagements per unit of reach. */
  engagementRate: number;
  posts30d: number;
  bestPost: string;
};

const PROFILES: Profile[] = [
  {
    platform: "youtube",
    handle: "@fedkiit",
    displayName: "FED KIIT",
    audience: 4_820,
    audienceLabel: "subscribers",
    // Shorts push reach well past subscriber count.
    reachFactor: 9.4,
    engagementRate: 0.031,
    posts30d: 12,
    bestPost: "Why 9 of 10 campus startups die before month 6",
  },
  {
    platform: "youtube",
    handle: "@fedkiit-shorts",
    displayName: "FED KIIT Shorts",
    audience: 1_340,
    audienceLabel: "subscribers",
    reachFactor: 22.6,
    engagementRate: 0.024,
    posts30d: 28,
    bestPost: "Stop building. Go talk to 10 users today.",
  },
  {
    platform: "instagram",
    handle: "@fed.kiit",
    displayName: "FED KIIT",
    audience: 11_200,
    audienceLabel: "followers",
    reachFactor: 3.8,
    engagementRate: 0.042,
    posts30d: 21,
    bestPost: "Demo day carousel: 8 teams, 8 pitches",
  },
  {
    platform: "linkedin",
    handle: "fed-kiit",
    displayName: "FED KIIT (Page)",
    audience: 3_460,
    audienceLabel: "followers",
    // Narrow reach, but the audience is the one that converts.
    reachFactor: 2.1,
    engagementRate: 0.078,
    posts30d: 9,
    bestPost: "What we learned running 14 founder office hours",
  },
  {
    platform: "x",
    handle: "@fedkiit",
    displayName: "FED KIIT",
    audience: 2_050,
    audienceLabel: "followers",
    reachFactor: 1.6,
    engagementRate: 0.019,
    posts30d: 44,
    bestPost: "Thread: every mistake in our first pitch deck",
  },
  {
    platform: "facebook",
    handle: "FEDKIIT",
    displayName: "FED KIIT (Page)",
    audience: 6_740,
    audienceLabel: "page likes",
    // Organic Page reach really is this bad - the layout should show it.
    reachFactor: 0.42,
    engagementRate: 0.011,
    posts30d: 7,
    bestPost: "E-Summit 2026 registrations are open",
  },
];

export function buildDemoWorkspace(): DemoWorkspace {
  const rand = seeded(20261206);

  const accounts: DemoAccount[] = PROFILES.map((profile, index) => {
    const reach = Math.round(profile.audience * profile.reachFactor);
    const engagements = Math.round(reach * profile.engagementRate);

    // A 30-day series with a weekly rhythm: posting days spike, weekends dip.
    // Flat noise would hide whether the chart can render real seasonality.
    const reachSeries = Array.from({ length: 30 }, (_, day) => {
      const weekday = (day + index) % 7;
      const weekendDip = weekday === 5 || weekday === 6 ? 0.72 : 1;
      const drift = 1 + (day / 30) * 0.3;
      const noise = 0.82 + rand() * 0.36;
      return Math.round((reach / 30) * weekendDip * drift * noise);
    });

    return {
      id: `demo-${profile.platform}-${index}`,
      platform: profile.platform,
      handle: profile.handle,
      displayName: profile.displayName,
      audience: profile.audience,
      audienceLabel: profile.audienceLabel,
      reach,
      engagements,
      posts30d: profile.posts30d,
      engagementRate: Math.round(profile.engagementRate * 1000) / 10,
      reachSeries,
      bestPost: {
        title: profile.bestPost,
        reach: Math.round(reach * (0.18 + rand() * 0.1)),
        engagements: Math.round(engagements * (0.22 + rand() * 0.12)),
      },
    };
  });

  const audience = accounts.reduce((a, x) => a + x.audience, 0);
  const reach = accounts.reduce((a, x) => a + x.reach, 0);
  const engagements = accounts.reduce((a, x) => a + x.engagements, 0);
  const posts30d = accounts.reduce((a, x) => a + x.posts30d, 0);

  return {
    demo: true,
    accounts,
    totals: {
      audience,
      reach,
      engagements,
      posts30d,
      // Computed from the totals, NOT averaged from the per-account rates: a
      // mean of rates weights a 7-post Facebook Page the same as a 44-post X
      // account and quietly produces a number that is not true of anything.
      engagementRate: reach > 0 ? Math.round((engagements / reach) * 1000) / 10 : 0,
    },
  };
}
