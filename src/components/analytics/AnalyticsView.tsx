"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  ChartLineUp,
  Eye,
  Users,
  FilmSlate,
  ThumbsUp,
  Flask,
  Broadcast,
} from "@phosphor-icons/react";

import { PageHeader } from "@/components/app/PageHeader";
import { AreaChart } from "@/components/viz/AreaChart";
import { BarChart } from "@/components/viz/BarChart";
import { ChartFrame } from "@/components/viz/ChartFrame";
import { DataState, type PageState } from "@/components/viz/DataState";
import { StatTile } from "@/components/viz/StatTile";
import { useApiResource } from "@/lib/client/useApiResource";
import { buildDemoAnalytics, DEMO_NOTICE } from "@/lib/analytics/demo";
import { buildDemoWorkspace } from "@/lib/analytics/workspace-demo";
import { WorkspaceOverview } from "./WorkspaceOverview";
import { WorkspaceAccounts, type Account } from "./WorkspaceAccounts";

type Payload = {
  state: PageState;
  reason?: string | null;
  channel?: {
    title: string;
    customUrl: string | null;
    avatarUrl: string | null;
    createdAt: string;
    views: number;
    subscribers: number;
    videos: number;
  };
  medianViews?: number;
  formats?: {
    label: string;
    count: number;
    medianViews: number;
    engagementPerMille: number;
  }[];
  timeline?: {
    id: string;
    title: string;
    publishedAt: string;
    views: number;
    likes: number;
    comments: number;
    format: string | null;
  }[];
};

const LOADING: Payload = { state: "loading" };

const compact = (n: number) =>
  new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);

export function AnalyticsView() {
  const [demo, setDemo] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const { data: live } = useApiResource<Payload>("/api/analytics/youtube", LOADING);

  // Every connected account, not just YouTube. This is a separate request
  // because it fans out across platforms and must not delay the detail charts
  // below it - and because one platform being slow should not hold the page.
  const { data: workspace } = useApiResource<{
    state: string;
    accounts: Account[];
    totals: {
      connectedAccounts: number;
      reportingAccounts: number;
      audience: number;
      audienceFrom: number;
    } | null;
  }>("/api/analytics/workspace", { state: "loading", accounts: [], totals: null });

  // Demo data REPLACES the live payload only while the toggle is on, and never
  // stands in for a failed request: flipping it off puts the real state
  // (including an error) straight back on screen.
  const data: Payload = demo ? (buildDemoAnalytics() as unknown as Payload) : live;

  const { channel, timeline, formats } = data;

  return (
    <div>
      <PageHeader
        eyebrow="All platforms"
        title={demo ? "Workspace performance" : "Across your accounts"}
        icon={ChartLineUp}
        description={
          demo
            ? "Every connected account across every platform, in one view. This is the shape the page takes once more than YouTube is wired up - shown here with sample data so the layout can be judged."
            : "Every account you have connected, measured where the platform allows it and explained where it does not. Nothing here is modelled or estimated - if a value could not be computed, it is absent rather than filled in."
        }
        action={
          <button
            type="button"
            onClick={() => setDemo((d) => !d)}
            aria-pressed={demo}
            className={demo ? "dash-btn-primary !py-1.5 !text-xs" : "dash-btn-ghost !py-1.5 !text-xs"}
          >
            {demo ? <Broadcast size={13} weight="fill" /> : <Flask size={13} weight="fill" />}
            {demo ? "Show live data" : "Show sample data"}
          </button>
        }
      />

      {/* Persistent while the toggle is on. A demo mode you can forget you are
          in is how a screenshot of invented numbers ends up in a deck. */}
      {demo && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-[var(--status-warn)]/35 bg-[var(--status-warn)]/[0.09] p-3.5"
        >
          <Flask
            size={16}
            weight="fill"
            className="mt-px shrink-0 text-[var(--status-warn)]"
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold text-white">
              Sample data — this is not your channel
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--dash-body)]">
              {DEMO_NOTICE} Switch back to live data with the button above.
            </p>
          </div>
        </motion.div>
      )}

      {/* In demo mode the workspace view sits ABOVE the per-account detail:
          the combined picture is the product, the single-channel charts are
          the drill-down. */}
      {demo && (
        <div className="mb-5">
          <WorkspaceOverview
            workspace={buildDemoWorkspace()}
            selected={account}
            onSelect={setAccount}
          />
        </div>
      )}

      {/* LIVE multi-platform view. Connecting six accounts does not give six
          sets of charts - the platforms genuinely differ in what they expose -
          so each card either carries real numbers or says, in that platform's
          own terms, why it cannot. The YouTube charts below are the
          drill-down, not the whole story. */}
      {!demo && workspace.accounts.length > 0 && (
        <div className="mb-5">
          <WorkspaceAccounts accounts={workspace.accounts} totals={workspace.totals} />
        </div>
      )}

      {!demo && workspace.accounts.length > 0 && (
        <h2 className="dash-card-header mb-3 mt-1 text-sm font-medium text-white/70">
          YouTube detail
        </h2>
      )}

      {data.state !== "ok" || !channel ? (
        <DataState
          state={data.state === "ok" ? "error" : data.state}
          reason={data.reason}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {demo && (
            <h2 className="font-display text-sm font-semibold text-white">
              Account detail
              <span className="ml-2 font-normal text-white/40">
                per-video breakdown for one YouTube account
              </span>
            </h2>
          )}

          <motion.div
            className="dash-card flex items-center gap-4"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            {channel.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={channel.avatarUrl}
                alt=""
                width={48}
                height={48}
                className="size-12 shrink-0 rounded-full object-cover"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-display text-base font-semibold text-white">
                {channel.title}
              </h2>
              <p className="truncate text-xs text-[var(--dash-label)]">
                {channel.customUrl ?? "no custom URL"} · channel created{" "}
                {new Date(channel.createdAt).toLocaleDateString()}
              </p>
            </div>
            <span className="dash-status-pill shrink-0">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-[var(--status-ok)]"
              />
              Live
            </span>
          </motion.div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label="Subscribers"
              value={channel.subscribers}
              icon={Users}
              accent="var(--viz-1)"
            />
            <StatTile
              label="Lifetime views"
              value={channel.views}
              icon={Eye}
              accent="var(--viz-2)"
            />
            <StatTile
              label="Videos published"
              value={channel.videos}
              icon={FilmSlate}
              accent="var(--viz-3)"
            />
            <StatTile
              label="Median views / recent upload"
              value={data.medianViews ?? 0}
              icon={ThumbsUp}
              accent="var(--viz-1)"
              spark={timeline?.map((t) => t.views)}
            />
          </div>

          {timeline && timeline.length > 1 ? (
            <ChartFrame
              title="Views per upload, oldest to newest"
              caption="Each point is one video. Views accumulate over a video's whole life, so older uploads have had longer to earn them - read the shape, not a trend line."
              series={[
                { label: "Views", color: "var(--viz-1)" },
                { label: "Likes", color: "var(--viz-2)" },
              ]}
              table={{
                columns: ["Published", "Title", "Views", "Likes", "Comments"],
                rows: timeline.map((t) => [
                  new Date(t.publishedAt).toLocaleDateString(),
                  t.title,
                  t.views.toLocaleString(),
                  t.likes.toLocaleString(),
                  t.comments.toLocaleString(),
                ]),
              }}
            >
              <AreaChart
                height={240}
                valueFormat={compact}
                series={[
                  {
                    label: "Views",
                    color: "var(--viz-1)",
                    points: timeline.map((t) => ({
                      x: new Date(t.publishedAt).toLocaleDateString("en", {
                        month: "short",
                        day: "numeric",
                      }),
                      y: t.views,
                    })),
                  },
                  {
                    label: "Likes",
                    color: "var(--viz-2)",
                    points: timeline.map((t) => ({
                      x: new Date(t.publishedAt).toLocaleDateString("en", {
                        month: "short",
                        day: "numeric",
                      }),
                      y: t.likes,
                    })),
                  },
                ]}
              />
            </ChartFrame>
          ) : (
            <div className="dash-card">
              <p className="text-sm text-[var(--dash-label)]">
                This channel has fewer than two uploads, so there is no shape to
                plot yet. The numbers above are still live.
              </p>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            {formats && formats.length > 0 ? (
              <ChartFrame
                title="Your formats compared"
                caption="Median views by video length, for your own uploads. This is the comparison that tells you where to spend effort."
                table={{
                  columns: ["Format", "Videos", "Median views", "Likes / 1k views"],
                  rows: formats.map((f) => [
                    f.label,
                    f.count,
                    f.medianViews.toLocaleString(),
                    f.engagementPerMille,
                  ]),
                }}
              >
                <BarChart
                  valueFormat={compact}
                  bars={formats.map((f) => ({
                    label: f.label,
                    value: f.medianViews,
                    note: `${f.count} video${f.count === 1 ? "" : "s"} · ${f.engagementPerMille} likes per 1k views`,
                  }))}
                />
              </ChartFrame>
            ) : null}

            {timeline && timeline.length > 0 ? (
              <ChartFrame
                title="Best performing recent uploads"
                caption="Your top videos from the most recent 20, by views."
                table={{
                  columns: ["Title", "Views", "Likes"],
                  rows: [...timeline]
                    .sort((a, b) => b.views - a.views)
                    .slice(0, 8)
                    .map((t) => [
                      t.title,
                      t.views.toLocaleString(),
                      t.likes.toLocaleString(),
                    ]),
                }}
              >
                <BarChart
                  valueFormat={compact}
                  barColor="var(--viz-3)"
                  bars={[...timeline]
                    .sort((a, b) => b.views - a.views)
                    .slice(0, 8)
                    .map((t) => ({
                      label: t.title,
                      value: t.views,
                      note: `${compact(t.likes)} likes · ${compact(t.comments)} comments`,
                    }))}
                />
              </ChartFrame>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
