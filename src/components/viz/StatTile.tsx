"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { TrendDown, TrendUp, Minus, type Icon } from "@phosphor-icons/react";

/**
 * A single headline number.
 *
 * Deliberately NOT a chart. One value has no shape to show, and a one-bar bar
 * chart or a lone donut is decoration pretending to be analysis. The number
 * itself, large, with its label and its direction, is the honest form.
 *
 * The optional sparkline is the exception: it adds the shape of change over
 * time, which the number alone cannot carry.
 */
export function StatTile({
  label,
  value,
  unit,
  delta,
  deltaLabel,
  icon: TileIcon,
  spark,
  accent = "var(--viz-1)",
}: {
  label: string;
  value: number | string;
  unit?: string;
  /** Signed change. Positive is not automatically good - see `goodWhen`. */
  delta?: number | null;
  deltaLabel?: string;
  icon?: Icon;
  spark?: number[];
  accent?: string;
}) {
  const reduceMotion = useReducedMotion();
  const numeric = typeof value === "number" ? value : null;

  // Animate a 0..1 progress value, and DERIVE the displayed number from it.
  // Storing the number itself would mean writing state synchronously inside
  // the effect whenever the prop changed; deriving keeps the effect to one job
  // (drive the animation frame) and the render pure.
  const [progress, setProgress] = useState(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion || numeric === null) return;

    const duration = 900;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now: number) {
      const t = Math.min((now - start) / duration, 1);
      // easeOutCubic: fast first, settling at the end.
      setProgress(1 - Math.pow(1 - t, 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    });

    return () => cancelAnimationFrame(frame);
  }, [numeric, reduceMotion]);

  // Preserve the value's own precision. Rounding to an integer turned a 3.5%
  // engagement rate into "4%" - a real loss of meaning on small rates, where
  // the decimal IS the signal.
  const decimals =
    numeric === null || Number.isInteger(numeric)
      ? 0
      : Math.min((String(numeric).split(".")[1] ?? "").length, 2);

  const shown =
    numeric === null
      ? null
      : Number((numeric * progress).toFixed(decimals));

  const DirIcon = delta == null ? Minus : delta > 0 ? TrendUp : delta < 0 ? TrendDown : Minus;
  const dirColor =
    delta == null || delta === 0
      ? "var(--status-idle)"
      : delta > 0
        ? "var(--status-ok)"
        : "var(--status-danger)";

  return (
    <motion.div
      className="dash-tile relative overflow-hidden p-4"
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="mb-2.5 flex items-center gap-2">
        {TileIcon ? (
          <span
            className="dash-icon-chip"
            style={{ color: accent }}
            aria-hidden="true"
          >
            <TileIcon size={14} weight="fill" />
          </span>
        ) : null}
        <span className="dash-label truncate">{label}</span>
      </div>

      <p className="flex items-baseline gap-1.5">
        <span className="font-display text-[26px] font-semibold leading-none tracking-tight text-white tabular-nums">
          {shown === null
            ? value
            : shown.toLocaleString(undefined, {
                minimumFractionDigits: decimals,
                maximumFractionDigits: decimals,
              })}
        </span>
        {unit ? (
          <span className="text-xs text-[var(--dash-label)]">{unit}</span>
        ) : null}
      </p>

      {delta !== undefined ? (
        <p
          className="mt-2 flex items-center gap-1 text-[11px]"
          style={{ color: dirColor }}
        >
          <DirIcon size={12} weight="bold" aria-hidden="true" />
          <span className="font-semibold tabular-nums">
            {delta == null ? "--" : `${delta > 0 ? "+" : ""}${delta}%`}
          </span>
          {deltaLabel ? (
            <span className="text-[var(--dash-label)]">{deltaLabel}</span>
          ) : null}
        </p>
      ) : null}

      {spark && spark.length > 1 ? (
        <Sparkline values={spark} color={accent} />
      ) : null}
    </motion.div>
  );
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const reduceMotion = useReducedMotion();
  const W = 120;
  const H = 28;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;

  const d = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * W;
      const y = H - ((v - min) / span) * H;
      return `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-3 w-full"
      style={{ height: H }}
      aria-hidden="true"
    >
      <motion.path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        initial={reduceMotion ? false : { pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true }}
        transition={{ duration: reduceMotion ? 0 : 1, ease: "easeOut" }}
      />
    </svg>
  );
}
