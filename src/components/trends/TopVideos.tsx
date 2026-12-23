"use client";

import { motion } from "framer-motion";
import { Eye, ThumbsUp, Clock, Hash, ArrowSquareOut } from "@phosphor-icons/react";

export type TopVideo = {
  id: string;
  title: string;
  channelTitle: string;
  views: number;
  likes: number;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  publishedAt: string;
};

const compact = (n: number) =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

function durationLabel(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds <= 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

function formatTone(seconds: number | null): { label: string; color: string } {
  if (seconds === null) return { label: "Unknown", color: "var(--status-idle)" };
  if (seconds <= 60) return { label: "Short", color: "var(--viz-3)" };
  if (seconds <= 480) return { label: "Mid", color: "var(--viz-1)" };
  return { label: "Long", color: "var(--viz-2)" };
}

/**
 * The ranked list of what is actually working on a topic.
 *
 * A ranked list beats a bar chart here. Ten rows of real titles, channels and
 * view counts is the thing a creator reads and acts on; three aggregate bars
 * compress exactly the detail that makes it useful, and take more vertical
 * space doing it. The format badge carries what the bars used to say.
 *
 * Rank is shown because the ordering IS the information - these are sorted by
 * views, so position means something.
 */
export function TopVideos({
  videos,
  tags,
  topic,
}: {
  videos: TopVideo[];
  tags: { tag: string; count: number }[];
  topic: string | null;
}) {
  if (videos.length === 0) return null;

  const maxViews = Math.max(...videos.map((v) => v.views), 1);

  return (
    <motion.section
      className="flex flex-col gap-4"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <div className="dash-card dash-card--flush">
        <header className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--dash-border)] p-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Top {Math.min(videos.length, 10)} right now
              {topic ? (
                <span className="font-normal text-white/45"> · {topic}</span>
              ) : null}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--dash-label)]">
              Ranked by views, published in the last 90 days. Real videos - open
              any of them.
            </p>
          </div>
        </header>

        <ol className="divide-y divide-[var(--dash-border)]">
          {videos.slice(0, 10).map((video, i) => {
            const tone = formatTone(video.durationSeconds);
            const share = (video.views / maxViews) * 100;

            return (
              <motion.li
                key={video.id}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: Math.min(i * 0.04, 0.4) }}
                className="relative"
              >
                {/* A recessive bar behind the row, so relative scale is
                    readable without a separate chart. */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 bg-white/[0.022]"
                  style={{ width: `${share}%` }}
                />

                <a
                  href={`https://www.youtube.com/watch?v=${video.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative flex items-center gap-3 p-3 transition-colors hover:bg-white/[0.03]"
                >
                  <span className="w-5 shrink-0 text-center font-display text-sm font-semibold tabular-nums text-white/30">
                    {i + 1}
                  </span>

                  {video.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={video.thumbnailUrl}
                      alt=""
                      width={64}
                      height={36}
                      loading="lazy"
                      className="h-9 w-16 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <span className="h-9 w-16 shrink-0 rounded bg-white/[0.05]" />
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-[13px] font-medium text-white">
                      {video.title}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--dash-label)]">
                      <span className="truncate max-w-[180px]">{video.channelTitle}</span>
                      <span className="flex items-center gap-0.5 tabular-nums">
                        <Eye size={10} weight="fill" />
                        {compact(video.views)}
                      </span>
                      <span className="flex items-center gap-0.5 tabular-nums">
                        <ThumbsUp size={10} weight="fill" />
                        {compact(video.likes)}
                      </span>
                      <span className="flex items-center gap-0.5 tabular-nums">
                        <Clock size={10} weight="fill" />
                        {durationLabel(video.durationSeconds)}
                      </span>
                    </p>
                  </div>

                  <span
                    className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      color: tone.color,
                      borderColor: `color-mix(in srgb, ${tone.color} 35%, transparent)`,
                      background: `color-mix(in srgb, ${tone.color} 10%, transparent)`,
                    }}
                  >
                    {tone.label}
                  </span>

                  <ArrowSquareOut
                    size={13}
                    className="shrink-0 text-white/20 transition-colors group-hover:text-white/60"
                    aria-hidden="true"
                  />
                </a>
              </motion.li>
            );
          })}
        </ol>
      </div>

      {tags.length > 0 && (
        <div className="dash-card">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-semibold text-white">
            <Hash size={14} weight="bold" aria-hidden="true" />
            Tags these videos actually use
          </h3>
          <p className="mt-0.5 text-xs text-[var(--dash-label)]">
            Only tags appearing on more than one video, so these are patterns
            rather than one creator&apos;s habit. Size reflects how many.
          </p>
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <li
                key={t.tag}
                className="rounded-full border border-white/[0.09] bg-white/[0.03] px-2.5 py-1 text-white/70"
                style={{
                  // Count drives emphasis, capped so one dominant tag cannot
                  // blow out the layout.
                  fontSize: `${Math.min(11 + t.count * 0.6, 15)}px`,
                }}
                title={`On ${t.count} of the sampled videos`}
              >
                {t.tag}
                <span className="ml-1.5 tabular-nums text-white/30">{t.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </motion.section>
  );
}
