"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  ChatCircleText,
  Eye,
  Lightning,
  Target,
} from "@phosphor-icons/react";
import type { KpiMetric, MetricKey } from "@/types/analytics";

const KPI_ICONS: Record<MetricKey, typeof Eye> = {
  impressions: Eye,
  replies: ChatCircleText,
  engagement: Lightning,
  conversions: Target,
};

function Sparkline({ data, positive }: { data: number[]; positive: boolean }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 92;
  const height = 28;

  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * width;
      const y = height - ((val - min) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-7 w-[92px] overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={positive ? "#ff8a00" : "#f87171"}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

interface KpiSummaryGridProps {
  kpis: KpiMetric[];
  selectedMetric: MetricKey;
  onSelectMetric: (metric: MetricKey) => void;
}

export function KpiSummaryGrid({
  kpis,
  selectedMetric,
  onSelectMetric,
}: KpiSummaryGridProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {kpis.map((kpi) => {
        const Icon = KPI_ICONS[kpi.id];
        const isPositive = kpi.deltaPercent >= 0;
        const isSelected = selectedMetric === kpi.id;

        return (
          <button
            key={kpi.id}
            type="button"
            onClick={() => onSelectMetric(kpi.id)}
            className={`unify-panel-card flex flex-col justify-between rounded-xl p-4 text-left transition-all hover:border-white/20 ${
              isSelected ? "unify-panel-card--active" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-white/60">
                {kpi.label}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#ffae43]">
                <Icon weight="fill" size={16} />
              </span>
            </div>

            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="font-display text-2xl font-semibold tracking-tight text-white">
                  {kpi.formattedValue}
                </p>
                <span
                  className={`mt-1 inline-flex items-center gap-0.5 text-xs font-medium ${
                    isPositive ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {isPositive ? (
                    <ArrowUpRight weight="bold" size={13} />
                  ) : (
                    <ArrowDownRight weight="bold" size={13} />
                  )}
                  {isPositive ? "+" : ""}
                  {kpi.deltaPercent}% vs prior
                </span>
              </div>

              <Sparkline data={kpi.sparkline} positive={isPositive} />
            </div>
          </button>
        );
      })}
    </div>
  );
}
