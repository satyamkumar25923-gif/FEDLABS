"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Gauge, Lightning, Database } from "@phosphor-icons/react";

import { BarChart } from "@/components/viz/BarChart";
import { ChartFrame } from "@/components/viz/ChartFrame";

export type Usage = {
  todayUnits: number;
  dailyLimit: number;
  callsToday: number;
  cacheHitsToday: number;
  unitsSavedToday: number;
  byEndpoint: { endpoint: string; calls: number; units: number }[];
  last7Days: { day: string; units: number }[];
};

/**
 * What this dashboard costs to run.
 *
 * Included because quota is the constraint that actually takes a product like
 * this down, and it is invisible until it is fatal: the YouTube Data API bills
 * in units, not requests, so a page that feels cheap (one search box) can cost
 * 100x another (a whole trending board). Without this panel the first symptom
 * is every chart failing at once.
 *
 * It is also real data from the first request, which is why it belongs on a
 * page whose channel numbers are still zero.
 */
export function QuotaPanel({ usage }: { usage: Usage }) {
  const reduceMotion = useReducedMotion();
  const pct = Math.min((usage.todayUnits / usage.dailyLimit) * 100, 100);

  // Thresholds, not a gradient: the question is "do I need to act?", which has
  // three answers, so there are three states rather than a continuous ramp.
  const tone =
    pct >= 90
      ? "var(--status-danger)"
      : pct >= 70
        ? "var(--status-warn)"
        : "var(--status-ok)";

  return (
    <motion.section
      className="flex flex-col gap-4"
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.4 }}
    >
      <div className="dash-card">
        <div className="flex items-start gap-3">
          <span className="dash-icon-chip shrink-0" aria-hidden="true">
            <Gauge size={16} weight="fill" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-semibold text-white">
              API quota used today
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--dash-body)]">
              The YouTube Data API bills in units, not requests:{" "}
              <code className="rounded bg-black/40 px-1 font-mono text-[10px]">
                videos.list
              </code>{" "}
              costs 1,{" "}
              <code className="rounded bg-black/40 px-1 font-mono text-[10px]">
                search.list
              </code>{" "}
              costs 100. Resets at midnight Pacific.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <p className="font-display text-3xl font-semibold tabular-nums text-white">
              {usage.todayUnits.toLocaleString()}
              <span className="ml-1.5 text-base font-normal text-white/35">
                / {usage.dailyLimit.toLocaleString()} units
              </span>
            </p>
            <p className="text-xs text-[var(--dash-label)]">
              {usage.callsToday} call{usage.callsToday === 1 ? "" : "s"} ·{" "}
              {(100 - pct).toFixed(1)}% of today&apos;s budget left
            </p>
          </div>

          {/* A meter, not a chart: one value against one known ceiling. */}
          <div
            className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]"
            role="meter"
            aria-valuenow={usage.todayUnits}
            aria-valuemin={0}
            aria-valuemax={usage.dailyLimit}
            aria-label="YouTube API quota used today"
          >
            <motion.div
              className="h-full rounded-full"
              style={{ background: tone }}
              initial={{ width: reduceMotion ? `${pct}%` : 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="dash-tile flex items-start gap-2.5 p-3">
            <Database
              size={15}
              weight="fill"
              className="mt-px shrink-0 text-[var(--viz-3)]"
              aria-hidden="true"
            />
            <div>
              <p className="dash-label">Served from cache</p>
              <p className="mt-0.5 text-sm text-white">
                {usage.cacheHitsToday} request
                {usage.cacheHitsToday === 1 ? "" : "s"}
              </p>
              <p className="mt-0.5 text-[11px] text-white/35">
                {usage.unitsSavedToday.toLocaleString()} units not spent
              </p>
            </div>
          </div>

          <div className="dash-tile flex items-start gap-2.5 p-3">
            <Lightning
              size={15}
              weight="fill"
              className="mt-px shrink-0 text-[var(--viz-2)]"
              aria-hidden="true"
            />
            <div>
              <p className="dash-label">Topic searches left today</p>
              <p className="mt-0.5 text-sm text-white">
                ~
                {Math.max(
                  Math.floor((usage.dailyLimit - usage.todayUnits) / 101),
                  0
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-white/35">
                at 101 units each, uncached
              </p>
            </div>
          </div>
        </div>
      </div>

      {usage.byEndpoint.length > 0 && (
        <ChartFrame
          title="Where the quota goes"
          caption="Units consumed per endpoint over the last 7 days. The gap between call count and unit cost is the whole reason this panel exists."
          table={{
            columns: ["Endpoint", "Calls", "Units", "Units per call"],
            rows: usage.byEndpoint.map((e) => [
              e.endpoint,
              e.calls,
              e.units,
              e.calls > 0 ? Math.round(e.units / e.calls) : 0,
            ]),
          }}
        >
          <BarChart
            barColor="var(--viz-2)"
            bars={usage.byEndpoint.map((e) => ({
              label: e.endpoint,
              value: e.units,
              note: `${e.calls} call${e.calls === 1 ? "" : "s"} · ${
                e.calls > 0 ? Math.round(e.units / e.calls) : 0
              } units each`,
            }))}
          />
        </ChartFrame>
      )}
    </motion.section>
  );
}
