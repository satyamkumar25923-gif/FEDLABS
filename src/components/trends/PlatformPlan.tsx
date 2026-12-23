"use client";

import { motion } from "framer-motion";
import {
  Sparkle,
  Warning,
  CheckCircle,
  ArrowsLeftRight,
  Prohibit,
  Flask,
  ChartBar,
} from "@phosphor-icons/react";

import { PlatformLogo } from "@/components/connections/PlatformLogo";
import type { PlatformId } from "@/types/connections";

export type PlatformAdvice = {
  platform: string;
  verdict: "post" | "adapt" | "skip";
  confidence: "high" | "medium" | "low";
  evidence: "measured" | "inferred";
  format: string;
  hook: string;
  why: string;
  doNot: string;
};

export type Advice = {
  headline: string;
  readingOfTheData: string;
  platforms: PlatformAdvice[];
  crossPlatformWarning: string;
};

const VERDICT = {
  post: {
    label: "Post this",
    color: "var(--status-ok)",
    icon: CheckCircle,
  },
  adapt: {
    label: "Adapt first",
    color: "var(--status-info)",
    icon: ArrowsLeftRight,
  },
  skip: {
    label: "Skip",
    color: "var(--status-idle)",
    icon: Prohibit,
  },
} as const;

/**
 * Per-platform posting guidance.
 *
 * The evidence badge is the important control here. Only YouTube is measured;
 * every other platform is an inference from a YouTube signal. Showing that on
 * each card - rather than in a footnote - is what keeps this from quietly
 * presenting a guess as data.
 */
export function PlatformPlan({
  advice,
  connected = [],
}: {
  advice: Advice;
  /** Platforms the user actually holds an account for. */
  connected?: string[];
}) {
  const connectedSet = new Set(connected);

  // Advice for an account you HAVE is actionable today; advice for one you do
  // not is a reason to connect it. Ordering by that, rather than by the
  // model's arbitrary output order, puts the actionable half first.
  const ordered = [...advice.platforms].sort((a, b) => {
    const aHas = connectedSet.has(a.platform) ? 0 : 1;
    const bHas = connectedSet.has(b.platform) ? 0 : 1;
    return aHas - bHas;
  });

  return (
    <div className="flex flex-col gap-4">
      <motion.div
        className="dash-card"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <div className="flex items-start gap-3">
          <span className="dash-icon-chip shrink-0" aria-hidden="true">
            <Sparkle size={16} weight="fill" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold leading-snug text-white">
              {advice.headline}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dash-body)]">
              {advice.readingOfTheData}
            </p>
          </div>
        </div>
      </motion.div>

      <div className="grid gap-4 xl:grid-cols-2">
        {ordered.map((item, i) => {
          const verdict = VERDICT[item.verdict] ?? VERDICT.adapt;
          const VerdictIcon = verdict.icon;
          const measured = item.evidence === "measured";
          const isConnected = connectedSet.has(item.platform);

          return (
            <motion.article
              key={item.platform}
              className="dash-card flex h-full flex-col"
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.4, delay: i * 0.05 }}
            >
              <header className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.04]">
                  <PlatformLogo platform={item.platform as PlatformId} size={17} />
                </span>

                <div className="min-w-0 flex-1">
                  <h3 className="flex items-center gap-1.5 font-display text-sm font-semibold capitalize text-white">
                    {item.platform}
                    {isConnected ? (
                      <span className="rounded-full bg-[var(--viz-3)]/15 px-1.5 py-px text-[9px] font-medium uppercase tracking-wide text-[var(--viz-3)]">
                        Connected
                      </span>
                    ) : (
                      // Not a warning - just the difference between advice you
                      // can act on today and advice that needs an account first.
                      <span className="rounded-full border border-white/12 px-1.5 py-px text-[9px] font-medium uppercase tracking-wide text-white/35">
                        Not connected
                      </span>
                    )}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[var(--dash-label)]">
                    {item.format}
                  </p>
                </div>

                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    color: verdict.color,
                    borderColor: `color-mix(in srgb, ${verdict.color} 35%, transparent)`,
                    background: `color-mix(in srgb, ${verdict.color} 10%, transparent)`,
                  }}
                >
                  <VerdictIcon size={10} weight="fill" aria-hidden="true" />
                  {verdict.label}
                </span>
              </header>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {/* Measured vs inferred - never collapse these two. */}
                <span
                  className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{
                    color: measured ? "var(--status-ok)" : "var(--status-warn)",
                    borderColor: measured
                      ? "color-mix(in srgb, var(--status-ok) 30%, transparent)"
                      : "color-mix(in srgb, var(--status-warn) 30%, transparent)",
                  }}
                  title={
                    measured
                      ? "Based on measured YouTube data"
                      : "Inferred from a YouTube signal - this platform is not connected or not measured"
                  }
                >
                  {measured ? <ChartBar size={10} weight="fill" /> : <Flask size={10} weight="fill" />}
                  {measured ? "Measured" : "Inferred"}
                </span>
                <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-white/45">
                  {item.confidence} confidence
                </span>
              </div>

              <p className="mt-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 text-[13px] leading-relaxed text-white">
                <span className="dash-label mb-1 block text-[10px]">Hook</span>
                {item.hook}
              </p>

              <p className="mt-2.5 text-xs leading-relaxed text-[var(--dash-body)]">
                {item.why}
              </p>

              <p className="mt-2.5 flex items-start gap-1.5 text-xs leading-relaxed text-white/50">
                <Prohibit
                  size={13}
                  weight="fill"
                  className="mt-px shrink-0 text-[var(--status-danger)]"
                  aria-hidden="true"
                />
                {item.doNot}
              </p>
            </motion.article>
          );
        })}
      </div>

      <div className="dash-card flex items-start gap-3 border-[var(--status-warn)]/25">
        <Warning
          size={16}
          weight="fill"
          className="mt-px shrink-0 text-[var(--status-warn)]"
          aria-hidden="true"
        />
        <div>
          <p className="dash-label mb-1">If you cross-post this unchanged</p>
          <p className="text-sm leading-relaxed text-[var(--dash-body)]">
            {advice.crossPlatformWarning}
          </p>
        </div>
      </div>
    </div>
  );
}
