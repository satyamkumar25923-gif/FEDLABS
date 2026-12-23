"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";

export type Bar = { label: string; value: number; color?: string; note?: string };

/**
 * Horizontal bar chart - the right form for ranked magnitude with text labels.
 *
 * Horizontal, not vertical, because the categories here are names (subreddits,
 * video titles, formats). Vertical bars force either rotated labels or
 * truncation; horizontal bars give each label a full line to breathe.
 *
 * Mark spec applied: thin bars, 4px rounded ends on the data end only (the
 * baseline end stays square so it reads as anchored), a 2px surface-coloured
 * gap between bar and track, and values direct-labelled - with only one series
 * there is nothing to confuse them with, so no legend and no tooltip hunting.
 */
export function BarChart({
  bars,
  max,
  valueFormat = (n) => n.toLocaleString(),
  barColor = "var(--viz-seq-400)",
}: {
  bars: Bar[];
  max?: number;
  valueFormat?: (n: number) => string;
  barColor?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [hovered, setHovered] = useState<string | null>(null);
  const ceiling = max ?? Math.max(...bars.map((b) => b.value), 1);

  return (
    <ul className="flex flex-col gap-3">
      {bars.map((bar, i) => {
        const pct = ceiling > 0 ? (bar.value / ceiling) * 100 : 0;
        const active = hovered === bar.label;

        return (
          <li
            key={bar.label}
            onMouseEnter={() => setHovered(bar.label)}
            onMouseLeave={() => setHovered(null)}
            className="group"
          >
            <div className="mb-1.5 flex items-baseline gap-3">
              <span className="min-w-0 flex-1 truncate text-[13px] text-white/90">
                {bar.label}
              </span>
              <span className="shrink-0 text-[13px] font-semibold tabular-nums text-white">
                {valueFormat(bar.value)}
              </span>
            </div>

            {/* The track is a recessive surface, not a second data colour. */}
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.045]">
              <motion.div
                className="absolute inset-y-0 left-0 rounded-r-[4px]"
                style={{
                  background: bar.color ?? barColor,
                  // 2px surface gap so adjacent fills never bleed together.
                  boxShadow: active
                    ? `0 0 0 2px var(--viz-surface), 0 0 12px -2px ${bar.color ?? barColor}`
                    : undefined,
                }}
                initial={reduceMotion ? false : { width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{
                  duration: reduceMotion ? 0 : 0.75,
                  // Stagger reads as the data arriving, and makes the ranking
                  // legible as it draws rather than all at once.
                  delay: reduceMotion ? 0 : i * 0.06,
                  ease: [0.22, 1, 0.36, 1],
                }}
              />
            </div>

            {bar.note ? (
              <p className="mt-1 text-[11px] text-[var(--dash-label)]">
                {bar.note}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
