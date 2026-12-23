"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Lightbulb,
  FilmSlate,
  VideoCamera,
  Prohibit,
  Quotes,
  CheckCircle,
  Copy,
  TextAa,
} from "@phosphor-icons/react";

export type ContentIdea = {
  title: string;
  hook: string;
  angle: string;
  beats: string[];
  tags: string[];
  groundedIn: string;
  effort: "low" | "medium" | "high";
};

export type ContentIdeas = {
  readOfTopic: string;
  shortForm: ContentIdea[];
  longForm: ContentIdea[];
  titlePatterns: string[];
  avoid: string[];
};

const EFFORT = {
  low: { label: "Film today", color: "var(--status-ok)" },
  medium: { label: "Half a day", color: "var(--status-info)" },
  high: { label: "Needs prep", color: "var(--status-warn)" },
} as const;

function IdeaCard({
  idea,
  index,
  kind,
}: {
  idea: ContentIdea;
  index: number;
  kind: "short" | "long";
}) {
  const [copied, setCopied] = useState(false);
  const effort = EFFORT[idea.effort] ?? EFFORT.medium;

  const copy = async () => {
    // The whole brief, not just the title - what gets pasted into a notes app
    // needs to be usable on its own hours later.
    const text = [
      idea.title,
      "",
      `Hook: ${idea.hook}`,
      `Angle: ${idea.angle}`,
      "",
      "Beats:",
      ...idea.beats.map((b, i) => `${i + 1}. ${b}`),
      "",
      `Tags: ${idea.tags.join(", ")}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <motion.article
      className="dash-card flex h-full flex-col"
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.3) }}
    >
      <header className="flex items-start gap-2.5">
        <span
          className="grid size-7 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04]"
          aria-hidden="true"
        >
          {kind === "short" ? (
            <FilmSlate size={13} weight="fill" className="text-[var(--viz-3)]" />
          ) : (
            <VideoCamera size={13} weight="fill" className="text-[var(--viz-2)]" />
          )}
        </span>

        <h4 className="min-w-0 flex-1 font-display text-sm font-semibold leading-snug text-white">
          {idea.title}
        </h4>

        <span
          className="shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold"
          style={{
            color: effort.color,
            borderColor: `color-mix(in srgb, ${effort.color} 35%, transparent)`,
          }}
        >
          {effort.label}
        </span>
      </header>

      <p className="mt-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 text-[13px] leading-relaxed text-white">
        <span className="dash-label mb-1 flex items-center gap-1 text-[10px]">
          <Quotes size={9} weight="fill" aria-hidden="true" />
          First 2 seconds
        </span>
        {idea.hook}
      </p>

      <p className="mt-2.5 text-xs leading-relaxed text-[var(--dash-body)]">
        {idea.angle}
      </p>

      <ol className="mt-3 flex flex-col gap-1.5">
        {idea.beats.map((beat, i) => (
          <li key={i} className="flex gap-2 text-xs leading-relaxed text-white/70">
            <span className="shrink-0 tabular-nums text-white/25">{i + 1}.</span>
            {beat}
          </li>
        ))}
      </ol>

      <ul className="mt-3 flex flex-wrap gap-1">
        {idea.tags.map((tag) => (
          <li
            key={tag}
            className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-white/50"
          >
            {tag}
          </li>
        ))}
      </ul>

      {/* Why this idea exists, traceable to the real sample. An idea that
          cannot point at the data is the generic filler this feature is
          specifically built to avoid. */}
      <p className="mt-3 border-t border-[var(--dash-border)] pt-2.5 text-[11px] leading-relaxed text-white/35">
        <span className="font-semibold text-white/50">From the data:</span>{" "}
        {idea.groundedIn}
      </p>

      <button
        type="button"
        onClick={copy}
        className="dash-btn-ghost mt-3 self-start !py-1 !text-[11px]"
      >
        {copied ? (
          <>
            <CheckCircle size={11} weight="fill" />
            Copied
          </>
        ) : (
          <>
            <Copy size={11} />
            Copy brief
          </>
        )}
      </button>
    </motion.article>
  );
}

/**
 * Concrete, filmable content ideas for the searched topic.
 *
 * Deliberately NOT "post more Shorts about fundraising". Every card is a real
 * title with a hook, a shot order and tags, traceable to a specific signal in
 * the live sample. The model is instructed never to invent statistics, because
 * the creator will repeat them on camera.
 */
export function IdeasPanel({ ideas }: { ideas: ContentIdeas }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="dash-card">
        <div className="flex items-start gap-3">
          <span className="dash-icon-chip shrink-0" aria-hidden="true">
            <Lightbulb size={16} weight="fill" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-white">
              What to actually post
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--dash-body)]">
              {ideas.readOfTopic}
            </p>
          </div>
        </div>

        {ideas.titlePatterns.length > 0 && (
          <div className="mt-4">
            <p className="dash-label mb-2 flex items-center gap-1.5">
              <TextAa size={11} weight="bold" aria-hidden="true" />
              Title structures recurring in the real titles
            </p>
            <ul className="flex flex-col gap-1.5">
              {ideas.titlePatterns.map((pattern) => (
                <li
                  key={pattern}
                  className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-white/70"
                >
                  {pattern}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {ideas.shortForm.length > 0 && (
        <div>
          <h3 className="mb-2.5 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <FilmSlate size={14} weight="fill" className="text-[var(--viz-3)]" />
            Short form
            <span className="font-normal text-white/35">
              20-60s · one idea, one payoff
            </span>
          </h3>
          <div className="grid gap-4 xl:grid-cols-2">
            {ideas.shortForm.map((idea, i) => (
              <IdeaCard key={idea.title} idea={idea} index={i} kind="short" />
            ))}
          </div>
        </div>
      )}

      {ideas.longForm.length > 0 && (
        <div>
          <h3 className="mb-2.5 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <VideoCamera size={14} weight="fill" className="text-[var(--viz-2)]" />
            Long form
            <span className="font-normal text-white/35">
              8-15 min · narrative or teardown
            </span>
          </h3>
          <div className="grid gap-4 xl:grid-cols-2">
            {ideas.longForm.map((idea, i) => (
              <IdeaCard key={idea.title} idea={idea} index={i} kind="long" />
            ))}
          </div>
        </div>
      )}

      {ideas.avoid.length > 0 && (
        <div className="dash-card border-[var(--status-warn)]/25">
          <p className="dash-label mb-2 flex items-center gap-1.5">
            <Prohibit size={11} weight="fill" className="text-[var(--status-warn)]" />
            Traps on this topic
          </p>
          <ul className="flex flex-col gap-1.5">
            {ideas.avoid.map((item) => (
              <li
                key={item}
                className="flex gap-2 text-xs leading-relaxed text-[var(--dash-body)]"
              >
                <span aria-hidden="true" className="text-white/25">
                  —
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
