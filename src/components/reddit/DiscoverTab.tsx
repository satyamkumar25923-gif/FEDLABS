"use client";

import { useId, useState } from "react";
import { Eye, MagnifyingGlass } from "@phosphor-icons/react";

import {
  absolutePermalink,
  sendJson,
  subredditsOf,
  trendsUrl,
  watchLabel,
  type CommunitySelection,
  type ComposeDraft,
  type RedditWatch,
} from "@/lib/client/reddit";
import { CommunityPicker, FOCUS, INPUT, PanelHeading } from "./shared";
import { TrendResults } from "./TrendResults";

type Query = { topic: string; selection: CommunitySelection; nonce: number };

export const WATCH_INTERVALS = [
  { minutes: 60, label: "Hourly" },
  { minutes: 360, label: "Every 6 hours" },
  { minutes: 1440, label: "Daily" },
  { minutes: 10080, label: "Weekly" },
];

/**
 * Topic-first Reddit search. Nothing is fetched until the user submits a
 * topic - there is no "browse what's hot" mode by design (see the trends
 * route's header comment).
 */
export function DiscoverTab({
  onDraft,
  onReconnect,
  onWatchCreated,
}: {
  onDraft: (draft: ComposeDraft) => void;
  onReconnect: () => void;
  onWatchCreated: () => void;
}) {
  const id = useId();
  const [topic, setTopic] = useState("");
  const [selection, setSelection] = useState<CommunitySelection>({
    kind: "preset",
    presetId: "founders",
  });
  const [topicError, setTopicError] = useState<string | null>(null);
  const [query, setQuery] = useState<Query | null>(null);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = topic.trim();
    if (trimmed.length < 2) {
      setTopicError("Enter a topic of at least 2 characters. Reddit is only read in answer to a question.");
      return;
    }
    setTopicError(null);
    setQuery({ topic: trimmed, selection, nonce: Date.now() });
  };

  return (
    <div>
      <PanelHeading
        title="Discover what people are saying"
        description="Search a topic inside the communities you pick. Nothing is read from Reddit until you search, and results are cached for two hours so repeat searches cost nothing."
      />

      <form onSubmit={submit} noValidate className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <label htmlFor={`${id}-topic`} className="dash-label mb-2 block">
            Topic <span className="normal-case tracking-normal text-white/35">(required)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0 flex-1">
              <MagnifyingGlass
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30"
                aria-hidden="true"
              />
              <input
                id={`${id}-topic`}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. SaaS pricing, cold outreach, hiring first engineer"
                maxLength={120}
                required
                aria-invalid={topicError ? true : undefined}
                aria-describedby={topicError ? `${id}-topic-err` : undefined}
                className={`${INPUT} pl-8`}
              />
            </div>
            <button type="submit" className={`dash-btn-primary !py-2 !text-xs ${FOCUS}`}>
              Search Reddit
            </button>
          </div>
          {topicError ? (
            <p id={`${id}-topic-err`} role="alert" className="mt-1.5 text-[11px] text-[#fca5a5]">
              {topicError}
            </p>
          ) : null}
        </div>

        <CommunityPicker value={selection} onChange={setSelection} />
      </form>

      {query ? (
        <TrendResults
          key={query.nonce}
          url={trendsUrl(query.topic, query.selection)}
          onReconnect={onReconnect}
          onDraftFromPost={(post) =>
            onDraft({
              subreddit: post.subreddit,
              title: "",
              body: `Prompted by "${post.title}" (${absolutePermalink(post.permalink)})\n\n`,
            })
          }
          onDraftFromSignal={(signal, post) =>
            onDraft({
              subreddit: post.subreddit,
              title: "",
              body: `People in r/${post.subreddit} say: "${post.excerpt}"\n(${signal.label} - ${absolutePermalink(post.permalink)})\n\n`,
            })
          }
          actions={(data) => (
            <WatchButton
              topic={query.topic}
              subreddits={data.subreddits.length > 0 ? data.subreddits : subredditsOf(query.selection)}
              onCreated={onWatchCreated}
            />
          )}
        />
      ) : (
        <p className="mt-5 rounded-xl border border-dashed border-white/[0.09] p-5 text-center text-xs text-white/40">
          Results appear here after you search. Pick a topic you actually want answered - a
          product area, a problem, a competitor.
        </p>
      )}
    </div>
  );
}

function WatchButton({
  topic,
  subreddits,
  onCreated,
}: {
  topic: string;
  subreddits: string[];
  onCreated: () => void;
}) {
  const id = useId();
  const [interval, setIntervalMinutes] = useState(1440);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  const create = async () => {
    setBusy(true);
    setMessage(null);
    const result = await sendJson<{ ok: true; watch: RedditWatch }>("POST", "/api/reddit/watches", {
      label: watchLabel(topic, subreddits),
      topic,
      subreddits,
      intervalMinutes: interval,
    });
    setBusy(false);
    if (result.ok) {
      setMessage({ tone: "ok", text: "Saved. Find it in the Watches tab." });
      onCreated();
    } else {
      setMessage({ tone: "danger", text: result.error ?? "Could not save the watch." });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={`${id}-interval`} className="sr-only">
        How often to re-run this search
      </label>
      <select
        id={`${id}-interval`}
        value={interval}
        onChange={(e) => setIntervalMinutes(Number(e.target.value))}
        className={`rounded-lg border border-[var(--dash-border-strong)] bg-[var(--dash-tile)] px-2 py-1.5 text-xs text-white ${FOCUS}`}
      >
        {WATCH_INTERVALS.map((i) => (
          <option key={i.minutes} value={i.minutes}>
            {i.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => void create()}
        disabled={busy}
        className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}
      >
        <Eye size={13} aria-hidden="true" />
        {busy ? "Saving..." : "Watch this search"}
      </button>
      <span role="status" aria-live="polite" className="basis-full text-right text-[11px]">
        {message ? (
          <span className={message.tone === "ok" ? "text-[var(--status-ok)]" : "text-[#fca5a5]"}>
            {message.text}
          </span>
        ) : null}
      </span>
    </div>
  );
}
