"use client";

import { useState } from "react";
import type { MetricKey, TimeSeriesPoint } from "@/types/analytics";

const METRIC_OPTIONS: { id: MetricKey; label: string }[] = [
  { id: "impressions", label: "Impressions" },
  { id: "replies", label: "Replies" },
  { id: "engagement", label: "Engagement" },
  { id: "conversions", label: "Conversion Signals" },
];

interface PerformanceTrendChartProps {
  data: TimeSeriesPoint[];
  selectedMetric: MetricKey;
  onSelectMetric: (metric: MetricKey) => void;
}

export function PerformanceTrendChart({
  data,
  selectedMetric,
  onSelectMetric,
}: PerformanceTrendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const values = data.map((d) => d[selectedMetric]);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const range = maxVal - minVal || 1;

  const width = 720;
  const height = 240;
  const padX = 28;
  const padTop = 20;
  const padBottom = 32;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const coords = data.map((point, idx) => {
    const x =
      data.length > 1
        ? padX + (idx / (data.length - 1)) * plotW
        : padX + plotW / 2;
    const y =
      padTop + plotH - ((point[selectedMetric] - minVal) / range) * plotH;
    return { x, y, point };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${
          padTop + plotH
        } L ${coords[0].x.toFixed(1)} ${padTop + plotH} Z`
      : "";

  const activePoint =
    hoveredIdx !== null && coords[hoveredIdx] ? coords[hoveredIdx] : null;

  return (
    <section className="unify-panel-card rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Performance Trend
          </h2>
          <p className="text-xs text-white/50">
            Activity trajectory across connected accounts and AI agents
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] p-1">
          {METRIC_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectMetric(opt.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                selectedMetric === opt.id
                  ? "bg-gradient-to-r from-[#ffae43] to-[#ff6200] text-black"
                  : "text-white/60 hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-5">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full overflow-visible"
          role="img"
          aria-label={`Trend chart for ${selectedMetric}`}
        >
          <defs>
            <linearGradient id="analyticsAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ff8a00" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#ff8a00" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((step) => {
            const y = padTop + plotH * step;
            return (
              <line
                key={step}
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="4 4"
              />
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#analyticsAreaGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#ff8a00"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((c, idx) => (
            <g key={c.point.date}>
              <circle
                cx={c.x}
                cy={c.y}
                r={hoveredIdx === idx ? 5 : 3}
                fill={hoveredIdx === idx ? "#ffae43" : "#ff6200"}
                stroke="#0f1115"
                strokeWidth="1.5"
              />
              <text
                x={c.x}
                y={height - 8}
                textAnchor="middle"
                fill="rgba(255,255,255,0.45)"
                fontSize="11"
              >
                {c.point.label}
              </text>
              <rect
                x={c.x - 18}
                y={padTop}
                width={36}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            </g>
          ))}
        </svg>

        {activePoint && (
          <div className="pointer-events-none absolute right-4 top-2 rounded-lg border border-white/15 bg-[#0f1115]/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
            <p className="font-medium text-white/70">{activePoint.point.label}</p>
            <p className="mt-0.5 font-display text-sm font-semibold text-[#ffae43]">
              {activePoint.point[selectedMetric].toLocaleString("en-US")}{" "}
              <span className="text-[11px] font-normal text-white/50">
                {selectedMetric}
              </span>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
