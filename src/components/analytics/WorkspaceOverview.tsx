"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Users, Broadcast, Heart, PaperPlaneTilt } from "@phosphor-icons/react";

import { PlatformLogo } from "@/components/connections/PlatformLogo";
import { ChartFrame } from "@/components/viz/ChartFrame";
import { StatTile } from "@/components/viz/StatTile";
import type { DemoAccount, DemoWorkspace } from "@/lib/analytics/workspace-demo";

const compact = (n: number) =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

/**
 * Sparkline. Deliberately tiny and axis-free.
 *
 * Small multiples - one sparkline per account - rather than six overlapping
 * lines on shared axes. Six series on one chart is unreadable at any size, and
 * it would also force six categorical colours, which is past the point where a
 * palette can stay colourblind-safe. Each row keeps its own baseline, so the
 * comparison is of SHAPE, which is what a 30-day reach trend is for.
 */
function Sparkline({ values, color }: { values: number[]; color: string }) {
  const reduceMotion = useReducedMotion();
  if (values.length < 2) return null;

  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const width = 96;
  const height = 26;

  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - ((v - min) / span) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`30-day reach trend, from ${compact(values[0])} to ${compact(
        values[values.length - 1]
      )} per day`}
      className="shrink-0 overflow-visible"
    >
      <motion.polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduceMotion ? undefined : { pathLength: 0, opacity: 0 }}
        animate={reduceMotion ? undefined : { pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.9, ease: "easeOut" }}
      />
    </svg>
  );
}

/**
 * One row per connected account, across every platform.
 *
 * Bars are a SINGLE hue rather than one colour per platform. Platform identity
 * is carried by the logo and the name, which works for colourblind readers,
 * print and forced-colours mode - whereas six brand colours would be neither
 * validated nor distinguishable. Colour here encodes magnitude, not identity.
 */
export function WorkspaceOverview({
  workspace,
  selected,
  onSelect,
}: {
  workspace: DemoWorkspace;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { accounts, totals } = workspace;
  const active = selected
    ? accounts.filter((a) => a.id === selected)
    : accounts;

  const shown = active.length === 1 ? active[0] : null;

  const maxReach = Math.max(...accounts.map((a) => a.reach), 1);
  const maxRate = Math.max(...accounts.map((a) => a.engagementRate), 1);

  return (
    <div className="flex flex-col gap-5">
      {/* Account switcher. "All accounts" is the default because the whole
          point of the product is the combined view. */}
      <div className="dash-card">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelect(null)}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
              selected === null
                ? "border-white/30 bg-white/[0.09] text-white"
                : "border-white/[0.09] bg-white/[0.02] text-white/55 hover:border-white/20 hover:text-white"
            }`}
          >
            All accounts
            <span className="ml-1.5 tabular-nums text-white/35">
              {accounts.length}
            </span>
          </button>

          {accounts.map((account) => (
            <button
              key={account.id}
              type="button"
              onClick={() => onSelect(account.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] transition-colors ${
                selected === account.id
                  ? "border-white/30 bg-white/[0.09] text-white"
                  : "border-white/[0.09] bg-white/[0.02] text-white/55 hover:border-white/20 hover:text-white"
              }`}
            >
              <PlatformLogo platform={account.platform} size={11} />
              {account.handle}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label={shown ? shown.audienceLabel : "Total audience"}
          value={shown ? shown.audience : totals.audience}
          icon={Users}
          accent="var(--viz-1)"
        />
        <StatTile
          label="Reach, last 30 days"
          value={shown ? shown.reach : totals.reach}
          icon={Broadcast}
          accent="var(--viz-2)"
          spark={shown ? shown.reachSeries : undefined}
        />
        <StatTile
          label="Engagements, last 30 days"
          value={shown ? shown.engagements : totals.engagements}
          icon={Heart}
          accent="var(--viz-3)"
        />
        <StatTile
          label="Engagement rate"
          value={shown ? shown.engagementRate : totals.engagementRate}
          unit="%"
          icon={PaperPlaneTilt}
          accent="var(--viz-1)"
        />
      </div>

      {/* Only meaningful across more than one account. */}
      {active.length > 1 && (
        <>
          <ChartFrame
            title="Reach by account, last 30 days"
            caption="How many people each account actually put content in front of. Reach is not audience size - Facebook's organic Page reach sits below its follower count, which is normal and worth seeing."
            table={{
              columns: ["Account", "Platform", "Audience", "Reach (30d)", "Posts"],
              rows: accounts.map((a) => [
                a.handle,
                a.platform,
                a.audience.toLocaleString(),
                a.reach.toLocaleString(),
                a.posts30d,
              ]),
            }}
          >
            <ul className="flex flex-col gap-2.5">
              {accounts.map((account, i) => (
                <AccountBar
                  key={account.id}
                  account={account}
                  value={account.reach}
                  max={maxReach}
                  delay={i * 0.05}
                  format={compact}
                  note={`${account.posts30d} posts · ${compact(account.audience)} ${account.audienceLabel}`}
                  color="var(--viz-1)"
                />
              ))}
            </ul>
          </ChartFrame>

          <ChartFrame
            title="Engagement rate by account"
            caption="Engagements per 100 people reached - the one metric that compares fairly across platforms, because it is independent of audience size. Reach and engagement rate usually pull in opposite directions."
            table={{
              columns: ["Account", "Platform", "Engagements", "Rate %"],
              rows: accounts.map((a) => [
                a.handle,
                a.platform,
                a.engagements.toLocaleString(),
                a.engagementRate,
              ]),
            }}
          >
            <ul className="flex flex-col gap-2.5">
              {[...accounts]
                .sort((a, b) => b.engagementRate - a.engagementRate)
                .map((account, i) => (
                  <AccountBar
                    key={account.id}
                    account={account}
                    value={account.engagementRate}
                    max={maxRate}
                    delay={i * 0.05}
                    format={(n) => `${n}%`}
                    note={`${compact(account.engagements)} engagements`}
                    color="var(--viz-3)"
                  />
                ))}
            </ul>
          </ChartFrame>

          <div className="dash-card">
            <h3 className="font-display text-sm font-semibold text-white">
              30-day reach trend per account
            </h3>
            <p className="mt-0.5 text-xs text-[var(--dash-label)]">
              Small multiples, each on its own baseline - so you are comparing
              shape, not size. Six lines on one chart would be unreadable.
            </p>
            <ul className="mt-3 flex flex-col divide-y divide-[var(--dash-border)]">
              {accounts.map((account) => (
                <li
                  key={account.id}
                  className="flex items-center gap-3 py-2.5"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04]">
                    <PlatformLogo platform={account.platform} size={12} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-white">
                      {account.handle}
                    </p>
                    <p className="truncate text-[10.5px] text-[var(--dash-label)]">
                      best: {account.bestPost.title}
                    </p>
                  </div>
                  <Sparkline values={account.reachSeries} color="var(--viz-2)" />
                  <span className="w-14 shrink-0 text-right text-[12px] font-semibold tabular-nums text-white">
                    {compact(account.reach)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {shown && (
        <div className="dash-card">
          <p className="dash-label mb-1.5">Best performing post, last 30 days</p>
          <p className="text-sm font-medium text-white">{shown.bestPost.title}</p>
          <p className="mt-1 text-xs tabular-nums text-[var(--dash-label)]">
            {compact(shown.bestPost.reach)} reached ·{" "}
            {compact(shown.bestPost.engagements)} engagements ·{" "}
            {shown.posts30d} posts in the period
          </p>
        </div>
      )}
    </div>
  );
}

function AccountBar({
  account,
  value,
  max,
  delay,
  format,
  note,
  color,
}: {
  account: DemoAccount;
  value: number;
  max: number;
  delay: number;
  format: (n: number) => string;
  note: string;
  color: string;
}) {
  const reduceMotion = useReducedMotion();
  const pct = (value / max) * 100;

  return (
    <li className="flex items-center gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04]">
        <PlatformLogo platform={account.platform} size={12} />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-[12px] font-medium text-white">
            {account.handle}
            <span className="ml-1.5 font-normal capitalize text-white/35">
              {account.platform}
            </span>
          </p>
          <p className="shrink-0 text-[12px] font-semibold tabular-nums text-white">
            {format(value)}
          </p>
        </div>

        <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/[0.05]">
          <motion.div
            className="h-full rounded-full"
            style={{ background: color }}
            initial={reduceMotion ? { width: `${pct}%` } : { width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>

        <p className="mt-0.5 text-[10.5px] text-[var(--dash-label)]">{note}</p>
      </div>
    </li>
  );
}
