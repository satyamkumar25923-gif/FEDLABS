/**
 * Sample data for the Analytics page.
 *
 * WHY THIS EXISTS, and the rules that keep it safe.
 *
 * The connected channel is new and has no uploads, so every chart on Analytics
 * is legitimately empty. That makes the page impossible to evaluate - you
 * cannot tell a well-built chart from a broken one when both render nothing.
 * This generates a plausible channel so the charts can be seen working.
 *
 * It is NOT a fallback. The rules, enforced by how it is wired up:
 *
 *   1. It is OFF by default and only appears when the user turns it on.
 *   2. While it is on, the page carries a persistent banner and every chart
 *      frame is marked. It is never ambiguous which mode you are looking at.
 *   3. It never silently replaces a failed request. An API error still shows
 *      the error - a demo chart standing in for a broken call is exactly the
 *      lie this whole project avoids.
 *   4. It is deterministic, seeded from a fixed constant, so the numbers do
 *      not change between reloads. Numbers that drift on refresh are a tell
 *      that something is invented, and they also make the page impossible to
 *      talk about ("it said 4.2K a second ago").
 *
 * The shape matches the real API response exactly, so the components under
 * test are the same ones that render live data.
 */

export const DEMO_NOTICE =
  "Sample data, not this channel. Turned on manually to show the charts working while the connected channel has no uploads yet.";

/** Mulberry32: tiny, seeded, and good enough for plausible-looking numbers. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type DemoVideo = {
  id: string;
  title: string;
  publishedAt: string;
  views: number;
  likes: number;
  comments: number;
  format: "shorts" | "mid" | "long";
  thumbnailUrl: string | null;
};

/** Titles in the voice of a student entrepreneurship society, so the sample
 *  reads as this product's actual use case rather than generic filler. */
const TITLES: { title: string; format: DemoVideo["format"] }[] = [
  { title: "Why 9 of 10 campus startups die before month 6", format: "long" },
  { title: "We pitched to 12 investors. Here's every rejection reason.", format: "long" },
  { title: "The 3-slide pitch deck that got us our first cheque", format: "mid" },
  { title: "Cold email that actually got a reply from a VC", format: "shorts" },
  { title: "Stop building. Go talk to 10 users today.", format: "shorts" },
  { title: "How we got our first 100 users with zero ad spend", format: "mid" },
  { title: "Reading our first term sheet line by line", format: "long" },
  { title: "The one question every investor asked us", format: "shorts" },
  { title: "Founder equity split: the conversation nobody has early", format: "mid" },
  { title: "Our revenue after 90 days, with real screenshots", format: "mid" },
  { title: "Hostel room to first paying customer in 14 days", format: "long" },
  { title: "Don't incorporate yet. Here's why.", format: "shorts" },
  { title: "We burned 40k on ads so you don't have to", format: "mid" },
  { title: "What a seed round actually costs you in dilution", format: "long" },
  { title: "The campus network nobody is using properly", format: "shorts" },
  { title: "Building in public: month 1 numbers", format: "mid" },
  { title: "Why your landing page converts at 0.3%", format: "shorts" },
  { title: "Interview: a KIIT alum who raised a pre-seed", format: "long" },
];

/** Shorts reach further but convert attention less - the pattern real
 *  short-form data shows, so the demo teaches the same lesson the live data
 *  would. */
const PROFILE = {
  shorts: { base: 14_000, spread: 11_000, likeRate: 0.028, commentRate: 0.0018 },
  mid: { base: 4_200, spread: 2_600, likeRate: 0.052, commentRate: 0.0065 },
  long: { base: 2_400, spread: 1_900, likeRate: 0.071, commentRate: 0.011 },
} as const;

export type DemoPayload = {
  state: "ok";
  demo: true;
  channel: {
    title: string;
    customUrl: string | null;
    avatarUrl: string | null;
    createdAt: string;
    views: number;
    subscribers: number;
    videos: number;
  };
  medianViews: number;
  formats: {
    bucket: DemoVideo["format"];
    label: string;
    count: number;
    medianViews: number;
    engagementPerMille: number;
  }[];
  timeline: DemoVideo[];
};

const FORMAT_LABEL: Record<DemoVideo["format"], string> = {
  shorts: "Shorts (<=60s)",
  mid: "Mid (1-8 min)",
  long: "Long (8 min+)",
};

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export function buildDemoAnalytics(): DemoPayload {
  // Fixed seed: the same numbers every reload, so they can be discussed.
  const rand = seeded(20261206);

  // Anchored to a fixed date rather than "now" for the same reason - a demo
  // whose dates drift daily cannot be screenshotted or referred to.
  const anchor = new Date("2026-12-01T10:00:00Z").getTime();
  const DAY = 86_400_000;

  const timeline: DemoVideo[] = TITLES.map((entry, i) => {
    const profile = PROFILE[entry.format];
    // Slight upward drift over time, so the channel looks like it is growing -
    // which is the shape a real channel's chart has and the one the area chart
    // needs to be worth looking at.
    const growth = 1 + (i / TITLES.length) * 0.55;
    const views = Math.round((profile.base + rand() * profile.spread) * growth);

    return {
      id: `demo-${String(i + 1).padStart(2, "0")}`,
      title: entry.title,
      // Roughly every 5 days, oldest first.
      publishedAt: new Date(anchor - (TITLES.length - i) * 5 * DAY).toISOString(),
      views,
      likes: Math.round(views * profile.likeRate * (0.8 + rand() * 0.4)),
      comments: Math.round(views * profile.commentRate * (0.7 + rand() * 0.6)),
      format: entry.format,
      thumbnailUrl: null,
    };
  });

  const buckets = (["shorts", "mid", "long"] as const)
    .map((bucket) => {
      const inBucket = timeline.filter((v) => v.format === bucket);
      const totalViews = inBucket.reduce((a, v) => a + v.views, 0);
      const totalLikes = inBucket.reduce((a, v) => a + v.likes, 0);

      return {
        bucket,
        label: FORMAT_LABEL[bucket],
        count: inBucket.length,
        medianViews: median(inBucket.map((v) => v.views)),
        engagementPerMille:
          totalViews > 0
            ? Math.round((totalLikes / totalViews) * 1000 * 10) / 10
            : 0,
      };
    })
    .filter((b) => b.count > 0);

  const lifetimeViews = timeline.reduce((a, v) => a + v.views, 0);

  return {
    state: "ok",
    demo: true,
    channel: {
      title: "Sample channel (demo data)",
      customUrl: "@sample-not-real",
      avatarUrl: null,
      createdAt: "2026-06-14T00:00:00Z",
      views: lifetimeViews,
      // A plausible ratio rather than a round number: subscribers track
      // roughly 1.4% of lifetime views on a channel this size.
      subscribers: Math.round(lifetimeViews * 0.014),
      videos: timeline.length,
    },
    medianViews: median(timeline.map((v) => v.views)),
    formats: buckets,
    timeline,
  };
}
