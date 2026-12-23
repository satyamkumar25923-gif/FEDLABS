import "server-only";

import type { VideoStat } from "./api";

/**
 * Turns raw YouTube rows into per-platform insight.
 *
 * This file is the implementation of a product decision: trends do NOT
 * transfer between platforms. A format that wins on YouTube (a 12-minute
 * breakdown with a strong thumbnail) is not a format that wins on Instagram,
 * and averaging them produces advice that is wrong everywhere. So every number
 * here is computed from YouTube data only, and labelled as YouTube's.
 *
 * Everything below is derived from values the API actually returned. Nothing
 * is modelled, estimated, or filled in - if we cannot compute it, it is absent.
 */

/** YouTube treats <= 60s vertical uploads as Shorts. */
const SHORTS_MAX_SECONDS = 60;
const MID_MAX_SECONDS = 8 * 60;

export type FormatBucket = "shorts" | "mid" | "long";

export const FORMAT_LABEL: Record<FormatBucket, string> = {
  shorts: "Shorts (<=60s)",
  mid: "Mid (1-8 min)",
  long: "Long (8 min+)",
};

export function bucketOf(video: VideoStat): FormatBucket | null {
  if (video.durationSeconds === null) return null;
  if (video.durationSeconds <= SHORTS_MAX_SECONDS) return "shorts";
  if (video.durationSeconds <= MID_MAX_SECONDS) return "mid";
  return "long";
}

/** Median, not mean: view counts are heavily skewed by one viral outlier, and
 *  a mean would describe that outlier rather than the typical video. */
export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export type FormatStat = {
  bucket: FormatBucket;
  label: string;
  count: number;
  medianViews: number;
  /** Likes per 1,000 views. Comparable across videos of any size. */
  engagementPerMille: number;
};

export function formatMix(videos: VideoStat[]): FormatStat[] {
  const buckets: FormatBucket[] = ["shorts", "mid", "long"];

  return buckets
    .map((bucket) => {
      const inBucket = videos.filter((v) => bucketOf(v) === bucket);
      const views = inBucket.map((v) => v.views);
      const totalViews = views.reduce((a, b) => a + b, 0);
      const totalLikes = inBucket.reduce((a, v) => a + v.likes, 0);

      return {
        bucket,
        label: FORMAT_LABEL[bucket],
        count: inBucket.length,
        medianViews: median(views),
        engagementPerMille:
          totalViews > 0
            ? Math.round((totalLikes / totalViews) * 1000 * 10) / 10
            : 0,
      };
    })
    .filter((f) => f.count > 0);
}

export type TagStat = { tag: string; count: number };

/**
 * Most common tags across trending videos.
 *
 * Tags are the closest thing YouTube exposes to "what topic is hot". Creators
 * who omit tags are common, so a small sample is normal and the count is
 * reported honestly rather than scaled up to look fuller.
 */
export function topTags(videos: VideoStat[], limit = 8): TagStat[] {
  const counts = new Map<string, number>();

  for (const video of videos) {
    // Deduplicate within a video, so one over-tagged upload cannot dominate.
    const seen = new Set(video.tags.map((t) => t.toLowerCase().trim()));
    for (const tag of seen) {
      if (tag.length < 3 || tag.length > 30) continue;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .filter((t) => t.count > 1)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export type CategoryStat = { id: string; name: string; count: number; medianViews: number };

export function categoryMix(
  videos: VideoStat[],
  names: Map<string, string>,
  limit = 6
): CategoryStat[] {
  const groups = new Map<string, VideoStat[]>();

  for (const video of videos) {
    if (!video.categoryId) continue;
    const list = groups.get(video.categoryId) ?? [];
    list.push(video);
    groups.set(video.categoryId, list);
  }

  return [...groups.entries()]
    .map(([id, list]) => ({
      id,
      name: names.get(id) ?? `Category ${id}`,
      count: list.length,
      medianViews: median(list.map((v) => v.views)),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export type HourStat = { hour: number; label: string; count: number };

/**
 * What hour of day trending videos were published, in the viewer's timezone
 * offset supplied by the caller.
 *
 * Read this as "when the videos that are trending went live", NOT as "the best
 * time to post" - that would be a causal claim this data cannot support. The
 * UI wording reflects that distinction deliberately.
 */
export function publishHours(videos: VideoStat[], utcOffsetMinutes = 330): HourStat[] {
  const counts = new Array<number>(24).fill(0);

  for (const video of videos) {
    const published = new Date(video.publishedAt);
    if (Number.isNaN(published.getTime())) continue;
    const shifted = new Date(published.getTime() + utcOffsetMinutes * 60_000);
    counts[shifted.getUTCHours()] += 1;
  }

  return counts.map((count, hour) => ({
    hour,
    label: `${String(hour).padStart(2, "0")}:00`,
    count,
  }));
}

export type TrendSnapshot = {
  regionCode: string;
  sampleSize: number;
  capturedAt: string;
  formats: FormatStat[];
  tags: TagStat[];
  categories: CategoryStat[];
  hours: HourStat[];
  topVideos: {
    id: string;
    title: string;
    channelTitle: string;
    views: number;
    likes: number;
    comments: number;
    durationSeconds: number | null;
    format: FormatBucket | null;
    thumbnailUrl: string | null;
  }[];
};

export function buildTrendSnapshot(
  videos: VideoStat[],
  categoryNames: Map<string, string>,
  regionCode: string
): TrendSnapshot {
  return {
    regionCode,
    sampleSize: videos.length,
    capturedAt: new Date().toISOString(),
    formats: formatMix(videos),
    tags: topTags(videos),
    categories: categoryMix(videos, categoryNames),
    hours: publishHours(videos),
    topVideos: videos.slice(0, 10).map((v) => ({
      id: v.id,
      title: v.title,
      channelTitle: v.channelTitle,
      views: v.views,
      likes: v.likes,
      comments: v.comments,
      durationSeconds: v.durationSeconds,
      format: bucketOf(v),
      thumbnailUrl: v.thumbnailUrl,
    })),
  };
}
