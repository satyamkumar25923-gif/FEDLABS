"use client";

import { motion } from "framer-motion";
import { Target, Trophy, Info } from "@phosphor-icons/react";


export type FormatBenchmark = {
  format: string;
  label: string;
  yourMedianViews: number | null;
  yourCount: number;
  benchmarkMedianViews: number;
  benchmarkCount: number;
  indexVsBenchmark: number | null;
};

export type Benchmark = {
  basis: string;
  sampleSize: number;
  medianViews: number;
  engagementPerMille: number;
  formats: FormatBenchmark[];
  verdict: string | null;
  strongestFormat: { label: string; medianViews: number; count: number } | null;
};

const compact = (n: number) =>
  new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);

/**
 * What "working" looks like, next to what you have.
 *
 * The design decision that matters: when the channel has no videos in a
 * format, that bar is ABSENT, not zero. A zero-height bar reads as "you tried
 * and got nothing", which is a different and more discouraging claim than "you
 * have not published here yet". The table view spells out `n` either way.
 *
 * `basis` is rendered at the top rather than hidden in a caption, because a
 * benchmark without its sample stated is just an unsourced number.
 */
export function BenchmarkPanel({ benchmark }: { benchmark: Benchmark }) {
  const hasOwnData = benchmark.formats.some((f) => f.yourCount > 0);

  return (
    <motion.section
      className="flex flex-col gap-4"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <div className="dash-card">
        <div className="flex items-start gap-3">
          <span className="dash-icon-chip shrink-0" aria-hidden="true">
            <Target size={16} weight="fill" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-white">
              Benchmark: what performs in this space
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dash-body)]">
              {benchmark.verdict ??
                "This channel has no uploads yet, so there is nothing of yours to compare. The numbers below are what other people's videos achieve - a target to aim at, measured today."}
            </p>
            {/* The sample, stated plainly. A benchmark is other people's
                public videos, not a promise the platform makes. */}
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-white/35">
              <Info size={12} weight="fill" className="mt-px shrink-0" aria-hidden="true" />
              Sample: {benchmark.basis}.
            </p>
          </div>
        </div>

        {benchmark.strongestFormat && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--status-ok)]/25 bg-[var(--status-ok)]/[0.07] p-3.5">
            <Trophy
              size={16}
              weight="fill"
              className="shrink-0 text-[var(--status-ok)]"
              aria-hidden="true"
            />
            <p className="text-sm text-white/80">
              <span className="font-semibold text-white">
                {benchmark.strongestFormat.label}
              </span>{" "}
              performs best here:{" "}
              {benchmark.strongestFormat.medianViews.toLocaleString()} median
              views across {benchmark.strongestFormat.count} videos. Start
              there.
            </p>
          </div>
        )}
      </div>

      {/* A compact strip, not a bar chart. Three aggregate numbers do not
          justify a full chart frame, and the ranked list of real videos above
          carries the detail far better. */}
      <div className="dash-card">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-white">
            Median views by format
          </h3>
          <p className="text-[11px] text-[var(--dash-label)]">
            {hasOwnData
              ? "yours vs the sample"
              : "a format you have not published in shows no bar of yours"}
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          {benchmark.formats.map((f) => {
            const peak = Math.max(
              ...benchmark.formats.map((x) =>
                Math.max(x.benchmarkMedianViews, x.yourMedianViews ?? 0)
              ),
              1
            );

            return (
              <div key={f.format} className="dash-tile p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="dash-label">{f.label}</p>
                  {f.benchmarkCount < 3 && (
                    <span
                      className="text-[10px] text-[var(--status-warn)]"
                      title={`Only ${f.benchmarkCount} video(s) in this bucket - too few to be confident.`}
                    >
                      n={f.benchmarkCount}
                    </span>
                  )}
                </div>

                <p className="mt-1 font-display text-lg font-semibold tabular-nums text-white">
                  {compact(f.benchmarkMedianViews)}
                  <span className="ml-1 text-[11px] font-normal text-white/35">
                    sample median
                  </span>
                </p>

                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"
                  role="meter"
                  aria-valuenow={f.benchmarkMedianViews}
                  aria-valuemin={0}
                  aria-valuemax={peak}
                  aria-label={`${f.label} sample median views`}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${(f.benchmarkMedianViews / peak) * 100}%`,
                      background: "var(--viz-1)",
                    }}
                  />
                </div>

                {f.yourCount > 0 ? (
                  <p className="mt-2 text-[11px] text-white/60">
                    You: {compact(f.yourMedianViews!)} ·{" "}
                    <span className="tabular-nums">{f.indexVsBenchmark}%</span> of
                    sample ({f.yourCount} video{f.yourCount === 1 ? "" : "s"})
                  </p>
                ) : (
                  <p className="mt-2 text-[11px] text-white/30">
                    You have not published here yet
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

    </motion.section>
  );
}
