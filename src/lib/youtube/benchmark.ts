import "server-only";

import { formatMix, median, type FormatBucket } from "./insights";
import type { VideoStat } from "./api";

/**
 * Compares a channel against a reference sample of videos.
 *
 * Why this exists: a brand new channel has nothing to plot. "0 views, 0
 * videos" is true but useless, and a line chart of one point is worse than no
 * chart. What a new creator actually needs is the other half of the question -
 * what does working look like in this space, and how far off am I?
 *
 * So Analytics shows two things side by side: YOUR numbers (real, possibly
 * zero) and the BENCHMARK (real, from a live sample). The gap between them is
 * the insight, and it exists from day one.
 *
 * The honest framing, enforced by the types: a benchmark is a sample of other
 * people's public videos, not a target the platform promises. `basis` records
 * where the sample came from so the UI can state it rather than implying the
 * numbers are universal truth.
 */

export type FormatBenchmark = {
  format: FormatBucket;
  label: string;
  /** Your channel. Null when you have published nothing in this format. */
  yourMedianViews: number | null;
  yourCount: number;
  /** The reference sample. */
  benchmarkMedianViews: number;
  benchmarkCount: number;
  /**
   * Your median as a percentage of the benchmark median. Null when you have
   * no videos in this format - a ratio against zero is not a number, and
   * showing 0% would imply you tried and failed rather than not tried.
   */
  indexVsBenchmark: number | null;
};

export type Benchmark = {
  /** Human-readable description of where the sample came from. */
  basis: string;
  sampleSize: number;
  /** Benchmark median across the whole sample. */
  medianViews: number;
  /** Median likes per 1000 views - comparable across channel sizes. */
  engagementPerMille: number;
  formats: FormatBenchmark[];
  /** The gap, in plain words. Null when the channel has no videos at all. */
  verdict: string | null;
  /** Best-performing format in the sample, as a starting recommendation. */
  strongestFormat: { label: string; medianViews: number; count: number } | null;
};

function perMille(videos: VideoStat[]): number {
  const ratios = videos
    .filter((v) => v.views > 0)
    .map((v) => (v.likes / v.views) * 1000);
  return Math.round(median(ratios) * 10) / 10;
}

export function buildBenchmark(input: {
  yourVideos: VideoStat[];
  referenceVideos: VideoStat[];
  basis: string;
}): Benchmark {
  const { yourVideos, referenceVideos, basis } = input;

  const yourFormats = formatMix(yourVideos);
  const referenceFormats = formatMix(referenceVideos);

  const formats: FormatBenchmark[] = referenceFormats.map((ref) => {
    const yours = yourFormats.find((f) => f.bucket === ref.bucket);

    return {
      format: ref.bucket,
      label: ref.label,
      yourMedianViews: yours ? yours.medianViews : null,
      yourCount: yours?.count ?? 0,
      benchmarkMedianViews: ref.medianViews,
      benchmarkCount: ref.count,
      indexVsBenchmark:
        yours && ref.medianViews > 0
          ? Math.round((yours.medianViews / ref.medianViews) * 100)
          : null,
    };
  });

  const strongest = referenceFormats.reduce<(typeof referenceFormats)[number] | null>(
    (best, f) => {
      // Require more than one video before calling a format "strongest" - a
      // single lucky video is not a pattern, and this number drives advice.
      if (f.count < 2) return best;
      if (!best || f.medianViews > best.medianViews) return f;
      return best;
    },
    null
  );

  const yourMedian = median(yourVideos.map((v) => v.views));
  const referenceMedian = median(referenceVideos.map((v) => v.views));

  let verdict: string | null = null;
  if (yourVideos.length === 0) {
    verdict = null;
  } else if (referenceMedian === 0) {
    verdict = "The reference sample has no view data to compare against.";
  } else {
    const index = Math.round((yourMedian / referenceMedian) * 100);
    verdict =
      index >= 100
        ? `Your median video is at ${index}% of the benchmark - at or above what this sample achieves.`
        : `Your median video is at ${index}% of the benchmark. The gap is ${(
            referenceMedian - yourMedian
          ).toLocaleString()} views per video.`;
  }

  return {
    basis,
    sampleSize: referenceVideos.length,
    medianViews: referenceMedian,
    engagementPerMille: perMille(referenceVideos),
    formats,
    verdict,
    strongestFormat: strongest
      ? {
          label: strongest.label,
          medianViews: strongest.medianViews,
          count: strongest.count,
        }
      : null,
  };
}
