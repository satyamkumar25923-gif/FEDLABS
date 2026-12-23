"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useId, useMemo, useRef, useState } from "react";

export type Point = { x: string; y: number };
export type Series = { label: string; color: string; points: Point[] };

/**
 * Multi-series line/area chart with a crosshair tooltip.
 *
 * The hover layer is not optional: an on-screen chart that cannot be
 * interrogated forces the reader to estimate values off the axis. A crosshair
 * that snaps to the nearest x and reports every series at once is also how you
 * compare series, which is the whole reason they share an axis.
 *
 * ONE y-axis, always. Two measures on different scales get two charts or get
 * indexed to a common base - a dual axis lets the author choose the story by
 * choosing the scales, which is why it is the single most misleading chart.
 */
export function AreaChart({
  series,
  height = 200,
  valueFormat = (n) => n.toLocaleString(),
  yTicks = 4,
}: {
  series: Series[];
  height?: number;
  valueFormat?: (n: number) => string;
  yTicks?: number;
}) {
  const reduceMotion = useReducedMotion();
  const gradientId = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const W = 600;
  const H = height;
  const PAD = { top: 12, right: 12, bottom: 26, left: 44 };

  const xLabels = series[0]?.points.map((p) => p.x) ?? [];
  const count = xLabels.length;

  const maxY = useMemo(() => {
    const all = series.flatMap((s) => s.points.map((p) => p.y));
    const peak = Math.max(...all, 1);
    // Round the ceiling up to a readable number so the axis has round ticks.
    const magnitude = Math.pow(10, Math.floor(Math.log10(peak)));
    return Math.ceil(peak / magnitude) * magnitude;
  }, [series]);

  const xAt = useCallback(
    (i: number) =>
      count <= 1
        ? PAD.left
        : PAD.left + (i * (W - PAD.left - PAD.right)) / (count - 1),
    [count, PAD.left, PAD.right]
  );
  const yAt = useCallback(
    (v: number) =>
      PAD.top + (1 - v / maxY) * (H - PAD.top - PAD.bottom),
    [maxY, H, PAD.top, PAD.bottom]
  );

  const handleMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg || count === 0) return;
    const rect = svg.getBoundingClientRect();
    // Map client pixels into the viewBox coordinate system.
    const vx = ((event.clientX - rect.left) / rect.width) * W;
    const span = (W - PAD.left - PAD.right) / Math.max(count - 1, 1);
    const idx = Math.round((vx - PAD.left) / span);
    setActiveIndex(Math.min(Math.max(idx, 0), count - 1));
  };

  const ticks = Array.from({ length: yTicks + 1 }, (_, i) => (maxY / yTicks) * i);

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none"
        style={{ height }}
        role="img"
        aria-label={`Line chart: ${series.map((s) => s.label).join(", ")}`}
        onPointerMove={handleMove}
        onPointerLeave={() => setActiveIndex(null)}
      >
        <defs>
          {series.map((s, i) => (
            <linearGradient
              key={s.label}
              id={`${gradientId}-${i}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor={s.color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>

        {/* Grid and axis labels, kept deliberately recessive. */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={yAt(t)}
              y2={yAt(t)}
              stroke="var(--viz-grid)"
              strokeWidth="1"
            />
            <text
              x={PAD.left - 8}
              y={yAt(t) + 3.5}
              textAnchor="end"
              className="fill-[var(--dash-label)]"
              style={{ fontSize: 9 }}
            >
              {valueFormat(t)}
            </text>
          </g>
        ))}

        {/* x labels: show first, last and middle only, so they never collide. */}
        {xLabels.map((label, i) => {
          const show =
            i === 0 ||
            i === count - 1 ||
            (count > 4 && i === Math.floor((count - 1) / 2));
          if (!show) return null;
          return (
            <text
              key={`${label}-${i}`}
              x={xAt(i)}
              y={H - 8}
              textAnchor={i === 0 ? "start" : i === count - 1 ? "end" : "middle"}
              className="fill-[var(--dash-label)]"
              style={{ fontSize: 9 }}
            >
              {label}
            </text>
          );
        })}

        {series.map((s, si) => {
          const line = s.points
            .map((p, i) => `${i === 0 ? "M" : "L"} ${xAt(i)} ${yAt(p.y)}`)
            .join(" ");
          const area = `${line} L ${xAt(s.points.length - 1)} ${yAt(0)} L ${xAt(0)} ${yAt(0)} Z`;

          return (
            <g key={s.label}>
              <motion.path
                d={area}
                fill={`url(#${gradientId}-${si})`}
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: reduceMotion ? 0 : 0.6, delay: 0.3 }}
              />
              <motion.path
                d={line}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduceMotion ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{
                  duration: reduceMotion ? 0 : 1.1,
                  delay: reduceMotion ? 0 : si * 0.12,
                  ease: "easeOut",
                }}
              />
            </g>
          );
        })}

        {/* Crosshair */}
        {activeIndex !== null ? (
          <g>
            <line
              x1={xAt(activeIndex)}
              x2={xAt(activeIndex)}
              y1={PAD.top}
              y2={H - PAD.bottom}
              stroke="var(--viz-axis)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {series.map((s) => {
              const p = s.points[activeIndex];
              if (!p) return null;
              return (
                <circle
                  key={s.label}
                  cx={xAt(activeIndex)}
                  cy={yAt(p.y)}
                  r="4.5"
                  fill={s.color}
                  // 2px surface ring so overlapping markers stay distinct.
                  stroke="var(--viz-surface)"
                  strokeWidth="2"
                />
              );
            })}
          </g>
        ) : null}
      </svg>

      {activeIndex !== null ? (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-[120px] rounded-lg border border-[var(--dash-border-strong)] bg-[var(--dash-card-raised)] shadow-xl"
          style={{
            left: `${(xAt(activeIndex) / W) * 100}%`,
            transform:
              activeIndex > count / 2
                ? "translateX(calc(-100% - 10px))"
                : "translateX(10px)",
          }}
        >
          <p className="dash-label mb-1 text-[10px]">{xLabels[activeIndex]}</p>
          {series.map((s) => (
            <p
              key={s.label}
              className="flex items-center gap-2 text-[11px] text-white"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: s.color }}
              />
              <span className="flex-1 text-[var(--dash-body)]">{s.label}</span>
              <span className="font-semibold tabular-nums">
                {valueFormat(s.points[activeIndex]?.y ?? 0)}
              </span>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
