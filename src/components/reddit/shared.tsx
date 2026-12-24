"use client";

import { useId, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  ArrowSquareOut,
  CheckCircle,
  Info,
  PencilSimpleLine,
  Plus,
  Warning,
  WarningCircle,
  X,
} from "@phosphor-icons/react";

import {
  REDDIT_PRESETS,
  SENTIMENT_META,
  absolutePermalink,
  cleanSubreddit,
  compactNumber,
  type CommunitySelection,
  type RedditKeyword,
  type RedditPainSignal,
  type RedditSentimentShare,
} from "@/lib/client/reddit";

/** Visible keyboard focus. The dashboard has no global ring, so it is opted into. */
export const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60";

export const INPUT =
  "w-full rounded-lg border border-[var(--dash-border-strong)] bg-[var(--dash-tile)] px-3 py-2 text-sm text-white outline-none transition-colors placeholder:text-white/25 focus:border-white/35 disabled:cursor-not-allowed disabled:opacity-50";

/* ---------------------------------------------------------------- notice */

type Tone = "ok" | "warn" | "danger" | "info";

const TONE_COLOR: Record<Tone, string> = {
  ok: "var(--status-ok)",
  warn: "var(--status-warn)",
  danger: "var(--status-danger)",
  info: "var(--status-info)",
};

const TONE_ICON = {
  ok: CheckCircle,
  warn: Warning,
  danger: WarningCircle,
  info: Info,
} as const;

/** Inline banner in the same tinted-border style as the Connections banners. */
export function Notice({
  tone,
  title,
  children,
  action,
  onDismiss,
  className = "",
}: {
  tone: Tone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  const color = TONE_COLOR[tone];
  const ToneIcon = TONE_ICON[tone];
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border p-3.5 ${className}`}
      style={{
        borderColor: `color-mix(in srgb, ${color} 30%, transparent)`,
        background: `color-mix(in srgb, ${color} 8%, transparent)`,
      }}
    >
      <ToneIcon
        weight="fill"
        size={16}
        className="mt-px shrink-0"
        style={{ color }}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 text-sm leading-relaxed text-white/75">
        {title ? <p className="font-semibold text-white">{title}</p> : null}
        {children}
        {action ? <div className="mt-2.5 flex flex-wrap gap-2">{action}</div> : null}
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className={`rounded p-0.5 text-white/40 hover:text-white ${FOCUS}`}
        >
          <X size={14} />
        </button>
      ) : null}
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2.5 py-6 text-sm text-[var(--dash-label)]">
      <motion.span
        className="size-4 shrink-0 rounded-full border-2 border-white/15 border-t-white/70"
        animate={{ rotate: 360 }}
        transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
        aria-hidden="true"
      />
      {label}
    </div>
  );
}

/** Small header used at the top of each tab panel. */
export function PanelHeading({
  title,
  description,
  aside,
}: {
  title: string;
  description: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 max-w-2xl">
        <h3 className="font-display text-sm font-semibold text-white">{title}</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--dash-label)]">
          {description}
        </p>
      </div>
      {aside}
    </div>
  );
}

/* ------------------------------------------------------- community picker */

/**
 * Preset chips plus a custom list. Choosing a preset clears the custom list
 * and vice versa, because the trends route only honours one of them.
 */
export function CommunityPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: CommunitySelection;
  onChange: (next: CommunitySelection) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const custom = value.kind === "custom" ? value.subreddits : [];

  const add = () => {
    const names = draft
      .split(/[,\s]+/)
      .map((n) => n.trim())
      .filter(Boolean);
    if (names.length === 0) return;
    const clean: string[] = [];
    for (const raw of names) {
      const name = cleanSubreddit(raw);
      if (!name) {
        setError(`"${raw}" is not a valid subreddit name.`);
        return;
      }
      clean.push(name);
    }
    const merged = [...custom];
    for (const n of clean) {
      if (!merged.some((m) => m.toLowerCase() === n.toLowerCase())) merged.push(n);
    }
    if (merged.length > 12) {
      setError("Up to 12 communities per search.");
      return;
    }
    setError(null);
    setDraft("");
    onChange({ kind: "custom", subreddits: merged });
  };

  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="dash-label mb-2">Communities</legend>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Community presets">
        {REDDIT_PRESETS.map((preset) => {
          const active = value.kind === "preset" && value.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              title={`${preset.description} r/${preset.subreddits.join(", r/")}`}
              onClick={() => onChange({ kind: "preset", presetId: preset.id })}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors disabled:cursor-not-allowed ${FOCUS} ${
                active
                  ? "border-white/30 bg-white/[0.09] text-white"
                  : "border-white/[0.09] bg-white/[0.02] text-white/55 hover:border-white/20 hover:text-white"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {value.kind === "preset" ? (
        <p className="mt-2 text-[11px] text-white/40">
          Searching r/
          {(REDDIT_PRESETS.find((p) => p.id === value.presetId)?.subreddits ?? []).join(
            ", r/"
          )}
        </p>
      ) : null}

      <div className="mt-3">
        <label htmlFor={`${id}-custom`} className="text-[11px] text-white/55">
          Or your own communities
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id={`${id}-custom`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder="e.g. webdev, r/productivity"
            aria-describedby={error ? `${id}-err` : undefined}
            aria-invalid={error ? true : undefined}
            className={INPUT}
          />
          <button
            type="button"
            onClick={add}
            className={`dash-btn-ghost shrink-0 !px-3 !py-2 !text-xs ${FOCUS}`}
          >
            <Plus size={12} aria-hidden="true" />
            Add
          </button>
        </div>
        {error ? (
          <p id={`${id}-err`} role="alert" className="mt-1 text-[11px] text-[#fca5a5]">
            {error}
          </p>
        ) : null}
        {custom.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Selected communities">
            {custom.map((name) => (
              <li
                key={name}
                className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/[0.06] py-0.5 pl-2.5 pr-1 text-[11px] text-white"
              >
                r/{name}
                <button
                  type="button"
                  aria-label={`Remove r/${name}`}
                  onClick={() => {
                    const rest = custom.filter((n) => n !== name);
                    onChange(
                      rest.length > 0
                        ? { kind: "custom", subreddits: rest }
                        : { kind: "preset", presetId: "founders" }
                    );
                  }}
                  className={`rounded-full p-0.5 text-white/50 hover:text-white ${FOCUS}`}
                >
                  <X size={10} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </fieldset>
  );
}

/* ----------------------------------------------------------- insights UI */

export function SentimentBreakdown({ sentiment }: { sentiment: RedditSentimentShare[] }) {
  const total = sentiment.reduce((sum, s) => sum + s.posts, 0);
  if (total === 0) return null;
  return (
    <div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.045]"
        role="img"
        aria-label={sentiment
          .map((s) => `${SENTIMENT_META[s.sentiment].label} ${Math.round(s.share * 100)}%`)
          .join(", ")}
      >
        {sentiment.map((s) =>
          s.posts > 0 ? (
            <span
              key={s.sentiment}
              style={{
                width: `${(s.posts / total) * 100}%`,
                background: SENTIMENT_META[s.sentiment].color,
              }}
            />
          ) : null
        )}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/60">
        {sentiment.map((s) => (
          <li key={s.sentiment} className="flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ background: SENTIMENT_META[s.sentiment].color }}
              aria-hidden="true"
            />
            {SENTIMENT_META[s.sentiment].label}
            <span className="tabular-nums text-white">
              {s.posts} ({Math.round(s.share * 100)}%)
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-white/35">
        Keyword heuristic, not real sentiment analysis - use it to sort, not to quote.
      </p>
    </div>
  );
}

export function KeywordList({ keywords, max = 16 }: { keywords: RedditKeyword[]; max?: number }) {
  if (keywords.length === 0) {
    return <p className="text-xs text-white/45">No recurring terms in this sample.</p>;
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {keywords.slice(0, max).map((k) => (
        <li
          key={k.term}
          className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[11px] text-white/80"
          title={`${k.count} mentions across ${k.posts} posts`}
        >
          {k.term}
          <span className="ml-1.5 tabular-nums text-white/40">{k.posts}</span>
        </li>
      ))}
    </ul>
  );
}

export function PainSignalList({
  signals,
  onDraft,
}: {
  signals: RedditPainSignal[];
  onDraft?: (signal: RedditPainSignal, post: RedditPainSignal["posts"][number]) => void;
}) {
  const withPosts = signals.filter((s) => s.posts.length > 0);
  if (withPosts.length === 0) {
    return (
      <p className="text-xs text-white/45">
        No complaint phrasing (&ldquo;I wish&rdquo;, &ldquo;struggling with&rdquo;, &hellip;)
        found in this sample.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {withPosts.map((signal) => (
        <section key={signal.label} aria-label={`Pain signal: ${signal.label}`}>
          <h5 className="text-xs font-semibold text-white">
            {signal.label}
            <span className="ml-1.5 font-normal text-white/40">
              {signal.posts.length} post{signal.posts.length === 1 ? "" : "s"}
            </span>
          </h5>
          <ul className="mt-2 flex flex-col gap-2">
            {signal.posts.map((post) => (
              <li key={post.id} className="dash-tile p-3">
                <blockquote className="border-l-2 border-[var(--status-warn)]/50 pl-2.5 text-xs leading-relaxed text-white/75">
                  &ldquo;{post.excerpt}&rdquo;
                </blockquote>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/45">
                  <a
                    href={absolutePermalink(post.permalink)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex min-w-0 items-center gap-1 text-white/70 hover:text-white ${FOCUS}`}
                  >
                    <span className="truncate">{post.title}</span>
                    <ArrowSquareOut size={11} className="shrink-0" aria-hidden="true" />
                    <span className="sr-only">(opens Reddit in a new tab)</span>
                  </a>
                  <span>r/{post.subreddit}</span>
                  <span className="tabular-nums">{compactNumber(post.score)} pts</span>
                  <span className="tabular-nums">{compactNumber(post.comments)} comments</span>
                  {onDraft ? (
                    <button
                      type="button"
                      onClick={() => onDraft(signal, post)}
                      className={`ml-auto inline-flex items-center gap-1 rounded text-[11px] text-white/60 hover:text-white ${FOCUS}`}
                    >
                      <PencilSimpleLine size={11} aria-hidden="true" />
                      Draft a post about this
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Mini stat in a dash-tile, for dense grids where the animated StatTile is too heavy. */
export function MiniStat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="dash-tile p-3">
      <p className="dash-label">{label}</p>
      <p className="mt-1 font-display text-xl font-semibold tabular-nums text-white">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-white/40">{hint}</p> : null}
    </div>
  );
}
