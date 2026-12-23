"use client";

import { Sparkle } from "@phosphor-icons/react";
import type { AnalyticsInsight } from "@/types/analytics";

interface InsightsPanelProps {
  insights: AnalyticsInsight[];
}

export function InsightsPanel({ insights }: InsightsPanelProps) {
  return (
    <section className="unify-panel-card rounded-xl p-5">
      <div className="flex items-center gap-2">
        <Sparkle weight="fill" size={18} className="text-[#ffae43]" />
        <h2 className="font-display text-base font-semibold text-white">
          Actionable Insights
        </h2>
      </div>
      <p className="mt-0.5 text-xs text-white/50">
        Comparative takeaways across your social accounts and AI agents
      </p>

      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
        {insights.map((item) => (
          <article
            key={item.id}
            className="flex flex-col justify-between rounded-xl border border-white/10 bg-white/[0.03] p-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full border border-[#ff8a00]/30 bg-[#ff8a00]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#ffae43]">
                  {item.impactLabel}
                </span>
                <span className="text-[11px] font-medium text-white/55">
                  {item.metricBadge}
                </span>
              </div>
              <h3 className="mt-2.5 text-sm font-semibold text-white">
                {item.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-white/60">
                {item.summary}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
