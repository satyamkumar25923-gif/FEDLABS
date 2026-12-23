import "server-only";

import { z } from "zod";

import { generateJson } from "./gemini";
import type { TrendSnapshot } from "@/lib/youtube/insights";

/**
 * Turns a YouTube trend snapshot into per-platform posting advice.
 *
 * The product thesis, enforced here rather than left to the prompt's good
 * intentions: a trend does NOT transfer between platforms. A 12-minute
 * YouTube breakdown is not a Reel, is not a Reddit text post, is not a
 * LinkedIn carousel. So the model is never asked "what should I post?" in the
 * abstract - it is asked to TRANSLATE one observed signal into each
 * platform's native format, and to say where the translation fails.
 *
 * Honesty constraints baked into the contract:
 *
 * - The ONLY measured platform is YouTube. Advice for other platforms is an
 *   informed hypothesis derived from a YouTube signal, and every such item
 *   carries evidence: "measured" or "inferred". The UI shows that distinction,
 *   because presenting an inference as a measurement is how dashboards lie.
 *
 * - Each platform gets a "skip" verdict available. A recommender that always
 *   recommends is worthless - the useful answer is often "this topic does not
 *   work here".
 *
 * - The model is given real numbers and told to cite them. Advice that cannot
 *   point at a number in the snapshot is the kind of generic filler that makes
 *   AI features feel hollow.
 */

export const PLATFORM_TARGETS = [
  "youtube",
  "instagram",
  "reddit",
  "x",
  "linkedin",
] as const;

export type PlatformTarget = (typeof PLATFORM_TARGETS)[number];

const recommendationSchema = z.object({
  headline: z.string(),
  readingOfTheData: z.string(),
  platforms: z.array(
    z.object({
      platform: z.enum(PLATFORM_TARGETS),
      verdict: z.enum(["post", "adapt", "skip"]),
      confidence: z.enum(["high", "medium", "low"]),
      evidence: z.enum(["measured", "inferred"]),
      format: z.string(),
      hook: z.string(),
      why: z.string(),
      doNot: z.string(),
    })
  ),
  crossPlatformWarning: z.string(),
});

export type Recommendations = z.infer<typeof recommendationSchema>;

/** JSON Schema for Gemini's structured-output mode. */
const responseSchema = {
  type: "object",
  properties: {
    headline: { type: "string" },
    readingOfTheData: { type: "string" },
    platforms: {
      type: "array",
      items: {
        type: "object",
        properties: {
          platform: { type: "string", enum: [...PLATFORM_TARGETS] },
          verdict: { type: "string", enum: ["post", "adapt", "skip"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          evidence: { type: "string", enum: ["measured", "inferred"] },
          format: { type: "string" },
          hook: { type: "string" },
          why: { type: "string" },
          doNot: { type: "string" },
        },
        required: [
          "platform",
          "verdict",
          "confidence",
          "evidence",
          "format",
          "hook",
          "why",
          "doNot",
        ],
      },
    },
    crossPlatformWarning: { type: "string" },
  },
  required: ["headline", "readingOfTheData", "platforms", "crossPlatformWarning"],
} as const;

const SYSTEM = `You advise a founder-focused social media team at a student entrepreneurship society.

You will be given REAL measurements from the YouTube Data API. Follow these rules exactly.

1. ONLY YouTube is measured. Any statement about Instagram, Reddit, X or LinkedIn is an inference from a YouTube signal plus general platform knowledge. Mark those items evidence="inferred". Mark YouTube items evidence="measured".

2. Cite the actual numbers you were given. Reference specific median view counts, sample sizes, engagement rates or category counts. Never invent a number that is not in the data.

3. Respect sample size. If a format bucket has n=1 or n=2, say so and lower confidence. Do not build a recommendation on a single video.

4. Trends do not transfer between platforms. Translate the signal into each platform's NATIVE format. Never advise reposting the same asset everywhere.

5. "skip" is a valid and often correct verdict. Use it when a signal genuinely does not translate to a platform. Do not manufacture advice to fill every slot.

6. Be specific and concrete. "Post engaging content" is useless. Name the format, the angle and the hook.

7. doNot must name a real, specific failure mode for that platform.`;

export async function buildRecommendations(input: {
  snapshot: TrendSnapshot;
  mode: "board" | "topic";
  topic: string | null;
  audience: string;
}): Promise<Recommendations> {
  const { snapshot, mode, topic, audience } = input;

  const formats = snapshot.formats
    .map(
      (f) =>
        `  - ${f.label}: n=${f.count}, median ${f.medianViews.toLocaleString()} views, ${f.engagementPerMille} likes per 1000 views`
    )
    .join("\n");

  const categories = snapshot.categories
    .map((c) => `  - ${c.name}: ${c.count} videos, median ${c.medianViews.toLocaleString()} views`)
    .join("\n");

  const tags = snapshot.tags.length
    ? snapshot.tags.map((t) => `  - "${t.tag}" on ${t.count} videos`).join("\n")
    : "  (no tag appeared on more than one video)";

  const top = snapshot.topVideos
    .slice(0, 8)
    .map(
      (v) =>
        `  - "${v.title}" by ${v.channelTitle}: ${v.views.toLocaleString()} views, ${v.likes.toLocaleString()} likes, ${
          v.durationSeconds !== null ? `${Math.round(v.durationSeconds / 60)} min` : "unknown length"
        }`
    )
    .join("\n");

  const source =
    mode === "topic"
      ? `YouTube search for the topic "${topic}", ranked by view count, videos published in the last 90 days, region ${snapshot.regionCode}.`
      : `YouTube's national trending board (chart=mostPopular) for region ${snapshot.regionCode}. NOTE: this board reflects mass-market attention - music, gaming, entertainment - and is often NOT representative of a founder audience. Say so if the data shows it.`;

  const prompt = `AUDIENCE: ${audience}

DATA SOURCE: ${source}
SAMPLE SIZE: ${snapshot.sampleSize} videos
CAPTURED: ${snapshot.capturedAt}

FORMAT PERFORMANCE (median views, and likes per 1000 views):
${formats || "  (no format data)"}

CATEGORIES PRESENT:
${categories || "  (no category data)"}

RECURRING TAGS:
${tags}

TOP PERFORMING VIDEOS IN THIS SAMPLE:
${top || "  (none)"}

Produce posting guidance for this audience for each of: youtube, instagram, reddit, x, linkedin.

For each platform give the native format, a concrete hook, why this specific data supports it, and one specific thing not to do. Set verdict to "skip" where the signal genuinely does not translate.

crossPlatformWarning: state plainly what would go wrong if someone took the single best performing idea here and cross-posted it unchanged everywhere.

readingOfTheData: your honest read, including whether this sample is actually useful for this audience and where it is too small to trust.`;

  return generateJson({
    prompt,
    systemInstruction: SYSTEM,
    responseSchema: responseSchema as unknown as Record<string, unknown>,
    schema: recommendationSchema,
    temperature: 0.35,
  });
}
