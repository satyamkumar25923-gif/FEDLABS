import "server-only";

import { z } from "zod";

import { generateJson } from "./gemini";
import type { VideoStat } from "@/lib/youtube/api";
import type { TagStat } from "@/lib/youtube/insights";

/**
 * Generates CONCRETE content ideas for a topic - titles you could film, not
 * advice about filming.
 *
 * The distinction matters and is the whole point of this module. "Post more
 * Shorts about fundraising" is a category, and the creator still has to do all
 * the thinking. "Day 1 of raising our first 50L: the three questions every
 * investor asked" is an idea they can act on this afternoon.
 *
 * Grounding: the model is given the REAL top-performing titles and the REAL
 * recurring tags from a live sample of the topic, and is required to explain
 * each idea by reference to them. Without that it produces plausible-sounding
 * generic content-marketing filler, which is worse than nothing because it
 * looks like insight.
 *
 * Guardrails encoded in the prompt, learned from what goes wrong:
 * - no fabricated statistics or named sources, because a founder will repeat
 *   them on camera and be wrong in public;
 * - short-form and long-form are generated SEPARATELY with different
 *   structures, since a 45-second hook and a 12-minute narrative are not the
 *   same artifact at different lengths;
 * - every idea must be filmable by one person with a phone - a student
 *   society does not have a studio.
 */

const ideaSchema = z.object({
  title: z.string(),
  hook: z.string(),
  angle: z.string(),
  beats: z.array(z.string()),
  tags: z.array(z.string()),
  groundedIn: z.string(),
  effort: z.enum(["low", "medium", "high"]),
});

const ideasSchema = z.object({
  readOfTopic: z.string(),
  shortForm: z.array(ideaSchema),
  longForm: z.array(ideaSchema),
  titlePatterns: z.array(z.string()),
  avoid: z.array(z.string()),
});

export type ContentIdea = z.infer<typeof ideaSchema>;
export type ContentIdeas = z.infer<typeof ideasSchema>;

const ideaJsonSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    hook: { type: "string" },
    angle: { type: "string" },
    beats: { type: "array", items: { type: "string" } },
    tags: { type: "array", items: { type: "string" } },
    groundedIn: { type: "string" },
    effort: { type: "string", enum: ["low", "medium", "high"] },
  },
  required: ["title", "hook", "angle", "beats", "tags", "groundedIn", "effort"],
} as const;

const responseSchema = {
  type: "object",
  properties: {
    readOfTopic: { type: "string" },
    shortForm: { type: "array", items: ideaJsonSchema },
    longForm: { type: "array", items: ideaJsonSchema },
    titlePatterns: { type: "array", items: { type: "string" } },
    avoid: { type: "array", items: { type: "string" } },
  },
  required: ["readOfTopic", "shortForm", "longForm", "titlePatterns", "avoid"],
} as const;

const SYSTEM = `You are a content strategist for a university entrepreneurship society. Your audience is student founders and early-stage entrepreneurs in India.

You will be given REAL data from the YouTube Data API: the top-performing videos on a topic, their actual view counts, and the tags that recur across them.

Produce CONCRETE, FILMABLE IDEAS. Follow these rules exactly.

1. A title must be a real title, ready to use. Not a description of a title, not a category, not a template with a blank in it. "How we got our first 100 users with zero ad spend" is an idea. "Content about user acquisition" is not.

2. Every idea's groundedIn field must point at the given data: a specific title that performed well, a recurring tag, a view count, or an observed pattern. If you cannot ground an idea in the data, do not include it.

3. NEVER invent statistics, study results, named people, company revenue figures, or funding amounts. The creator will say these on camera. If an idea needs a number, it must be a number the creator fills in from their own experience - write it as a clearly marked placeholder like [your number].

4. Short-form and long-form are different artifacts, not one idea at two lengths.
   - shortForm: 20-60 seconds. ONE idea, one payoff. The hook must work in the first 2 seconds with no context. 3-4 beats maximum.
   - longForm: 8-15 minutes. A narrative or teardown with real substance. 5-7 beats, each a section that earns its minutes.

5. Every idea must be filmable by one student with a phone, in a hostel room or on campus, in under a day. No studio, no crew, no paid footage, no drone shots.

6. beats are the actual shot or section order - what happens, in sequence. Not themes.

7. tags are 3-5 tags to attach to the upload, preferring tags observed in the real data over invented ones.

8. effort is honest: low means film it today, high means it needs research, guests or editing time.

9. avoid lists specific traps for THIS topic - over-covered angles, things the data shows do not work, and claims a student founder cannot credibly make.

Produce 5 shortForm ideas and 3 longForm ideas.`;

export async function buildContentIdeas(input: {
  topic: string;
  videos: VideoStat[];
  tags: TagStat[];
  regionCode: string;
}): Promise<ContentIdeas> {
  const { topic, videos, tags, regionCode } = input;

  const top = videos
    .slice(0, 15)
    .map(
      (v, i) =>
        `${i + 1}. "${v.title}" - ${v.channelTitle}, ${v.views.toLocaleString()} views, ${
          v.likes.toLocaleString()
        } likes, ${
          v.durationSeconds !== null
            ? v.durationSeconds <= 60
              ? `${v.durationSeconds}s (short)`
              : `${Math.round(v.durationSeconds / 60)} min`
            : "unknown length"
        }`
    )
    .join("\n");

  const tagList = tags.length
    ? tags.map((t) => `"${t.tag}" (on ${t.count} of the videos)`).join(", ")
    : "(no tag recurred across more than one video)";

  const prompt = `TOPIC THE CREATOR SEARCHED FOR: "${topic}"
REGION: ${regionCode}
SAMPLE SIZE: ${videos.length} videos, published in the last 90 days, ranked by view count

TOP PERFORMING VIDEOS ON THIS TOPIC (real data):
${top || "(no videos found)"}

TAGS THAT RECUR ACROSS THESE VIDEOS (real data):
${tagList}

Using only this data plus general knowledge of the platforms, produce ideas.

readOfTopic: what this data actually shows about what works on this topic - including whether the sample is too small or too broad to be confident, and whether the top videos are from big channels a student cannot realistically compete with yet.

titlePatterns: 3-4 title structures you can see recurring in the real titles above, written so the creator can reuse them.

Remember: real titles, grounded in the data, filmable with a phone, no invented numbers.`;

  return generateJson({
    prompt,
    systemInstruction: SYSTEM,
    responseSchema: responseSchema as unknown as Record<string, unknown>,
    schema: ideasSchema,
    // Slightly higher than the analysis prompt: titles need variety, and at
    // 0.2 the model produces five rewordings of the same idea.
    temperature: 0.7,
  });
}
