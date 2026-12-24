import "server-only";

/**
 * Suggested communities to search IN, once the user has a topic.
 *
 * These are never scraped on their own. Reddit reading only ever happens in
 * answer to a topic the user typed - see migration 007 - so this list scopes
 * a search rather than defining one.
 *
 * They are a starting point, not a claim about what matters. They were
 * chosen because they are large, in English, and discuss building and selling
 * software - which is what a FED Labs member is likely researching. The user
 * can override them per request.
 *
 * Kept as data rather than hardcoded in the route so that adding a community
 * stays a one-line change and so the set can be shown in the UI.
 */
export const DEFAULT_SUBREDDITS = [
  "startups",
  "Entrepreneur",
  "SaaS",
  "indiehackers",
  "smallbusiness",
] as const;

/**
 * Named presets the UI can offer.
 *
 * Each exists because it answers a different question. Mixing them produces
 * a mush that is worse than either - r/india and r/SaaS have almost no
 * overlapping vocabulary, so keyword counts across both mean nothing.
 */
export const SUBREDDIT_PRESETS: {
  id: string;
  label: string;
  description: string;
  subreddits: string[];
}[] = [
  {
    id: "founders",
    label: "Founders & startups",
    description: "General startup discussion - problems, launches, failures.",
    subreddits: [...DEFAULT_SUBREDDITS],
  },
  {
    id: "building",
    label: "Builders & indie hackers",
    description: "People shipping products solo or in small teams.",
    subreddits: ["indiehackers", "SideProject", "microsaas", "SaaS"],
  },
  {
    id: "marketing",
    label: "Marketing & growth",
    description: "Distribution, acquisition and what is actually working.",
    subreddits: ["marketing", "growthhacking", "DigitalMarketing", "SEO"],
  },
  {
    id: "india",
    label: "India startup scene",
    description: "Indian market, hiring and regulation. Relevant to KIIT.",
    subreddits: ["IndiaStartups", "india", "developersIndia", "IndianStreetBets"],
  },
  {
    id: "students",
    label: "Students & early career",
    description: "What students are struggling with - the FED Labs audience.",
    subreddits: ["college", "cscareerquestions", "developersIndia", "GetStudying"],
  },
];

export function presetById(id: string): string[] | null {
  return SUBREDDIT_PRESETS.find((p) => p.id === id)?.subreddits ?? null;
}
