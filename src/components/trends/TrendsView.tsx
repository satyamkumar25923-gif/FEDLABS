"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  TrendUp,
  Clock,
  Tag,
  FilmSlate,
  Eye,

  Warning,
  MagnifyingGlass,
} from "@phosphor-icons/react";

import { useApiResource } from "@/lib/client/useApiResource";
import { PageHeader } from "@/components/app/PageHeader";
import { AreaChart } from "@/components/viz/AreaChart";
import { BarChart } from "@/components/viz/BarChart";
import { ChartFrame } from "@/components/viz/ChartFrame";
import { DataState, type PageState } from "@/components/viz/DataState";
import { StatTile } from "@/components/viz/StatTile";
import { TopicPicker } from "./TopicPicker";
import { PlatformPlan, type Advice } from "./PlatformPlan";
import { TopVideos, type TopVideo } from "./TopVideos";
import { BenchmarkPanel, type Benchmark } from "./BenchmarkPanel";
import { IdeasPanel, type ContentIdeas } from "./IdeasPanel";
import { PlatformCoverage } from "./PlatformCoverage";
import type { PlatformId } from "@/types/connections";

type Snapshot = {
  regionCode: string;
  sampleSize: number;
  capturedAt: string;
  formats: {
    bucket: string;
    label: string;
    count: number;
    medianViews: number;
    engagementPerMille: number;
  }[];
  tags: { tag: string; count: number }[];
  categories: { id: string; name: string; count: number; medianViews: number }[];
  hours: { hour: number; label: string; count: number }[];
  topVideos: {
    id: string;
    title: string;
    channelTitle: string;
    views: number;
    likes: number;
    comments: number;
    durationSeconds: number | null;
    format: string | null;
    thumbnailUrl: string | null;
  }[];
};

type Payload = {
  state: PageState;
  reason?: string | null;
  mode?: "board" | "topic";
  topic?: string | null;
  cached?: boolean;
  quotaCost?: number;
  fetchedAt?: string;
  snapshot?: Snapshot;
  thinSample?: boolean;
  topVideos?: TopVideo[];
  topicTags?: { tag: string; count: number }[];
  benchmark?: Benchmark;
};

type IdeasPayload = {
  state: string;
  reason?: string | null;
  ideas?: ContentIdeas;
};

const IDEAS_LOADING: IdeasPayload = { state: "loading" };

type AdvicePayload = {
  state: string;
  reason?: string | null;
  cached?: boolean;
  generatedAt?: string;
  recommendations?: Advice;
};

const ADVICE_LOADING: AdvicePayload = { state: "loading" };

const REGIONS = [
  { code: "IN", label: "India" },
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "AE", label: "UAE" },
];

const compact = (n: number) =>
  new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);

const LOADING: Payload = { state: "loading" };

export function TrendsView() {
  const [region, setRegion] = useState("IN");
  const [topic, setTopic] = useState("");

  const query = `region=${region}${topic ? `&topic=${encodeURIComponent(topic)}` : ""}`;

  const { data: payload } = useApiResource<Payload>(
    `/api/trends/youtube?${query}`,
    LOADING
  );

  // Advice is fetched alongside, not on demand: it reuses the snapshot the
  // trends call already paid for, and both are cached server-side.
  const { data: advice } = useApiResource<AdvicePayload>(
    `/api/ai/recommendations?${query}`,
    ADVICE_LOADING
  );

  // Which accounts exist, so the coverage panel can mark what is connected
  // and the advice can name the platforms the user actually posts on.
  // useApiResource requires a `state` field for its own loading/error
  // handling. /api/connections does not send one, so it is declared optional
  // and never read - the empty default is what renders until the list lands.
  const { data: connections } = useApiResource<{
    state: string;
    connections: { platform: PlatformId }[];
  }>("/api/connections", { state: "ok", connections: [] });

  const { data: ideas } = useApiResource<IdeasPayload>(
    `/api/ai/ideas?${query}`,
    IDEAS_LOADING
  );

  const snapshot = payload.snapshot;

  return (
    <div>
      <PageHeader
        eyebrow="All platforms"
        title="Trend intelligence"
        icon={TrendUp}
        description="Trends are platform-specific: a format that wins on YouTube is not the one that wins on Instagram. Discovery runs on the platforms that expose trend data - YouTube and Reddit - and the per-platform advice below then says what to do with it everywhere else. Nothing is averaged across platforms."
        action={
          <label className="flex items-center gap-2 text-xs">
            <span className="dash-label">Region</span>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="rounded-lg border border-[var(--dash-border-strong)] bg-[var(--dash-tile)] px-2.5 py-1.5 text-xs text-white outline-none focus:border-white/30"
            >
              {REGIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        }
      />

      {/* Stated up front, not buried: only two of the six platforms expose
          trend data for free. Someone who has connected six accounts should
          learn that here rather than infer it from a board that only ever
          moves when YouTube does. */}
      <div className="mb-5">
        <PlatformCoverage
          connected={[...new Set(connections.connections.map((c) => c.platform))]}
        />
      </div>

      <div className="mb-5">
        <TopicPicker topic={topic} onChange={setTopic} />
      </div>

      {payload.state === "no_results" ? (
        <NoResults topic={payload.topic ?? null} onClear={() => setTopic("")} />
      ) : payload.state === "quota_reserved" ? (
        <div className="dash-card border-[var(--status-warn)]/30">
          <h2 className="font-display text-sm font-semibold text-white">
            Topic search paused to protect today&apos;s quota
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--dash-body)]">
            {payload.reason}
          </p>
          <button
            type="button"
            onClick={() => setTopic("")}
            className="dash-btn-ghost mt-3 !py-1.5 !text-xs"
          >
            Back to the trending board
          </button>
        </div>
      ) : payload.state !== "ok" || !snapshot ? (
        <DataState
          state={payload.state === "ok" ? "error" : payload.state}
          reason={payload.reason}
        />
      ) : (
        <div className="flex flex-col gap-5">
          <motion.p
            className="dash-card flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--dash-label)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <span>
              Source: YouTube Data API{" "}
              <code className="text-white/70">
                {payload.mode === "topic" ? "search.list" : "chart=mostPopular"}
              </code>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              region <span className="text-white/70">{snapshot.regionCode}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>{snapshot.sampleSize} videos sampled</span>
            <span aria-hidden="true">·</span>
            <span>captured {new Date(snapshot.capturedAt).toLocaleTimeString()}</span>
            <span aria-hidden="true">·</span>
            <span>
              {payload.mode === "topic" ? (
                <>
                  topic search for{" "}
                  <span className="text-white/70">&ldquo;{payload.topic}&rdquo;</span>
                </>
              ) : (
                "national trending board"
              )}
            </span>
            <span aria-hidden="true">·</span>
            <span title="YouTube Data API quota units consumed by this request">
              {payload.cached
                ? "served from cache (0 units)"
                : `${payload.quotaCost ?? 0} quota units`}
            </span>
          </motion.p>

          {/* AI guidance sits ABOVE the raw charts: the charts are evidence,
              this is the answer the user actually came for. */}
          {payload.thinSample && (
            <div className="dash-card flex items-start gap-2.5 border-[var(--status-warn)]/30">
              <Warning
                size={15}
                weight="fill"
                className="mt-px shrink-0 text-[var(--status-warn)]"
                aria-hidden="true"
              />
              <p className="text-xs leading-relaxed text-[var(--dash-body)]">
                Only {snapshot.sampleSize} video
                {snapshot.sampleSize === 1 ? "" : "s"} matched this topic.
                Medians and format comparisons below are computed from too few
                videos to rely on - treat them as a hint, not a finding, and try
                a broader term.
              </p>
            </div>
          )}

          {payload.topVideos && payload.topVideos.length > 0 && (
            <TopVideos
              videos={payload.topVideos}
              tags={payload.topicTags ?? []}
              topic={payload.topic ?? null}
            />
          )}

          <IdeasSection ideas={ideas} hasTopic={Boolean(topic)} />

          {payload.benchmark && <BenchmarkPanel benchmark={payload.benchmark} />}

          <AdviceSection
            advice={advice}
            connected={[...new Set(connections.connections.map((c) => c.platform))]}
          />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label="Videos sampled"
              value={snapshot.sampleSize}
              icon={FilmSlate}
              accent="var(--viz-1)"
            />
            <StatTile
              label="Median views (top 10)"
              value={
                snapshot.topVideos.length
                  ? snapshot.topVideos
                      .map((v) => v.views)
                      .sort((a, b) => a - b)[
                      Math.floor(snapshot.topVideos.length / 2)
                    ]
                  : 0
              }
              icon={Eye}
              accent="var(--viz-2)"
            />
            <StatTile
              label="Dominant format"
              value={
                snapshot.formats.length
                  ? [...snapshot.formats].sort((a, b) => b.count - a.count)[0].label
                  : "--"
              }
              icon={FilmSlate}
              accent="var(--viz-3)"
            />
            <StatTile
              label="Peak publish hour"
              value={
                snapshot.hours.length
                  ? [...snapshot.hours].sort((a, b) => b.count - a.count)[0].label
                  : "--"
              }
              icon={Clock}
              accent="var(--viz-1)"
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartFrame
              title="Which format is trending"
              caption="Median views per format. Median, not mean - one viral outlier would otherwise describe the whole bucket."
              table={{
                columns: ["Format", "Videos", "Median views", "Likes / 1k views"],
                rows: snapshot.formats.map((f) => [
                  f.label,
                  f.count,
                  f.medianViews.toLocaleString(),
                  f.engagementPerMille,
                ]),
              }}
            >
              <BarChart
                bars={snapshot.formats.map((f) => ({
                  label: f.label,
                  value: f.medianViews,
                  note: `${f.count} video${f.count === 1 ? "" : "s"} · ${f.engagementPerMille} likes per 1k views`,
                }))}
                valueFormat={compact}
              />
            </ChartFrame>

            <ChartFrame
              title="When trending videos went live"
              caption="Publish hour of the videos currently trending (IST). Read this as what is on the board now, not as a recommended posting time - this data cannot support a causal claim."
              table={{
                columns: ["Hour", "Videos"],
                rows: snapshot.hours
                  .filter((h) => h.count > 0)
                  .map((h) => [h.label, h.count]),
              }}
            >
              <AreaChart
                height={210}
                series={[
                  {
                    label: "Videos published",
                    color: "var(--viz-2)",
                    points: snapshot.hours.map((h) => ({ x: h.label, y: h.count })),
                  },
                ]}
                valueFormat={(n) => String(Math.round(n))}
              />
            </ChartFrame>

            <ChartFrame
              title="Categories on the board"
              caption="How many of the sampled trending videos sit in each category."
              table={{
                columns: ["Category", "Videos", "Median views"],
                rows: snapshot.categories.map((c) => [
                  c.name,
                  c.count,
                  c.medianViews.toLocaleString(),
                ]),
              }}
            >
              {snapshot.categories.length ? (
                <BarChart
                  bars={snapshot.categories.map((c) => ({
                    label: c.name,
                    value: c.count,
                    note: `median ${compact(c.medianViews)} views`,
                  }))}
                  valueFormat={(n) => String(n)}
                />
              ) : (
                <p className="py-8 text-center text-sm text-[var(--dash-label)]">
                  No category data in this sample.
                </p>
              )}
            </ChartFrame>

            <ChartFrame
              title="Recurring tags"
              caption="Tags appearing on more than one trending video. Many creators omit tags, so a small sample here is normal and is not padded out."
              table={{
                columns: ["Tag", "Videos"],
                rows: snapshot.tags.map((t) => [t.tag, t.count]),
              }}
            >
              {snapshot.tags.length ? (
                <BarChart
                  bars={snapshot.tags.map((t) => ({ label: t.tag, value: t.count }))}
                  valueFormat={(n) => String(n)}
                  barColor="var(--viz-3)"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <Tag size={20} className="text-white/25" />
                  <p className="text-sm text-[var(--dash-label)]">
                    No tag appeared on more than one video in this sample.
                  </p>
                </div>
              )}
            </ChartFrame>
          </div>

        </div>
      )}
    </div>
  );
}


/** Renders the AI plan, or an honest reason it is absent. */
function AdviceSection({
  advice,
  connected,
}: {
  advice: AdvicePayload;
  connected: string[];
}) {
  if (advice.state === "ok" && advice.recommendations) {
    return <PlatformPlan advice={advice.recommendations} connected={connected} />;
  }

  if (advice.state === "loading") {
    return (
      <div className="dash-card flex items-center gap-3">
        <motion.span
          className="size-4 shrink-0 rounded-full border-2 border-white/15 border-t-white/70"
          animate={{ rotate: 360 }}
          transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
        />
        <p className="text-sm text-[var(--dash-label)]">
          Reading the data and writing per-platform guidance...
        </p>
      </div>
    );
  }

  if (advice.state === "no_api_key") {
    return (
      <div className="dash-card">
        <h3 className="font-display text-sm font-semibold text-white">
          Add a Gemini API key to get posting guidance
        </h3>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--dash-body)]">
          The charts below are the measurements. With a Gemini key, Unify also
          turns them into what to post on each platform - and what not to.
        </p>
        <a href="/dashboard/settings" className="dash-btn-primary mt-3 inline-flex">
          Open Settings
        </a>
      </div>
    );
  }

  if (advice.state === "ai_error" || advice.state === "api_error") {
    return (
      <div className="dash-card">
        <p className="dash-label mb-1">Guidance unavailable</p>
        <p className="text-sm text-[var(--dash-body)]">{advice.reason}</p>
      </div>
    );
  }

  return null;
}


/** Content ideas, or an honest reason they are absent. */
function IdeasSection({
  ideas,
  hasTopic,
}: {
  ideas: IdeasPayload;
  hasTopic: boolean;
}) {
  if (ideas.state === "ok" && ideas.ideas) {
    return <IdeasPanel ideas={ideas.ideas} />;
  }

  if (ideas.state === "loading") {
    return (
      <div className="dash-card flex items-center gap-3">
        <motion.span
          className="size-4 shrink-0 rounded-full border-2 border-white/15 border-t-white/70"
          animate={{ rotate: 360 }}
          transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
        />
        <p className="text-sm text-[var(--dash-label)]">
          {hasTopic
            ? "Reading what performs on this topic and writing filmable ideas..."
            : "Writing content ideas from the trending sample..."}
        </p>
      </div>
    );
  }

  if (ideas.state === "no_api_key") {
    return (
      <div className="dash-card">
        <h3 className="font-display text-sm font-semibold text-white">
          Add a Gemini API key to get content ideas
        </h3>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--dash-body)]">
          With a key, this page turns the ranked list above into concrete
          titles, hooks and shot orders you can film - each traceable to a real
          video in the sample.
        </p>
        <a href="/dashboard/settings" className="dash-btn-primary mt-3 inline-flex">
          Open Settings
        </a>
      </div>
    );
  }

  if (ideas.state === "ai_error" || ideas.state === "api_error") {
    return (
      <div className="dash-card">
        <p className="dash-label mb-1">Ideas unavailable</p>
        <p className="text-sm text-[var(--dash-body)]">{ideas.reason}</p>
      </div>
    );
  }

  return null;
}


/**
 * A topic that matched nothing.
 *
 * Not an error state: the request worked, the term is just too narrow, a
 * brand name, or misspelled. The quota was already spent getting that answer,
 * so the page says so - otherwise the obvious response is to retype it and
 * spend another 100 units.
 */
function NoResults({
  topic,
  onClear,
}: {
  topic: string | null;
  onClear: () => void;
}) {
  return (
    <div className="dash-card text-center">
      <MagnifyingGlass size={22} className="mx-auto text-white/20" aria-hidden="true" />
      <h2 className="mt-3 font-display text-base font-semibold text-white">
        No videos matched &ldquo;{topic}&rdquo;
      </h2>
      <p className="mx-auto mt-1.5 max-w-xl text-sm leading-relaxed text-[var(--dash-body)]">
        YouTube returned nothing for this term in the last 90 days. That usually
        means it is a brand or acronym rather than a subject people publish
        about, too narrow, or misspelled. Try what the audience would search -
        &ldquo;student entrepreneurship&rdquo; rather than an organisation name.
      </p>
      <p className="mt-2 text-[11px] text-white/35">
        The search ran, so it cost quota. This empty result is cached for 24
        hours, so retrying the same term is free.
      </p>
      <button type="button" onClick={onClear} className="dash-btn-primary mx-auto mt-4">
        Back to the trending board
      </button>
    </div>
  );
}
