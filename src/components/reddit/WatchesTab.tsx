"use client";

import { useId, useState } from "react";
import { ArrowClockwise, Eye, EyeSlash, Play, Plus, Trash } from "@phosphor-icons/react";

import { useApiResource } from "@/lib/client/useApiResource";
import {
  WATCH_FAILURE_LIMIT,
  intervalLabel,
  sendJson,
  subredditsOf,
  watchLabel,
  type CommunitySelection,
  type RedditWatch,
  type WatchRunResponse,
  type WatchesResource,
} from "@/lib/client/reddit";
import { relativeTime } from "@/components/connections/status";
import { CommunityPicker, FOCUS, INPUT, Notice, PanelHeading, Spinner } from "./shared";
import { TrendResults } from "./TrendResults";
import { WATCH_INTERVALS } from "./DiscoverTab";

const FALLBACK: WatchesResource = { state: "loading", watches: [], databaseReady: true };

/**
 * Saved searches re-run on a schedule. Replaces the prototype's browser
 * setInterval, which only ran while the tab stayed open and stopped the
 * moment the laptop slept.
 */
export function WatchesTab({
  refreshSignal,
  onReconnect,
}: {
  /** Bumped by the workspace when another tab creates a watch. */
  refreshSignal: number;
  onReconnect: () => void;
}) {
  // The query string is ignored by the route; changing it is what makes
  // useApiResource refetch when another tab saved a watch.
  const { data, reload } = useApiResource<WatchesResource>(
    `/api/reddit/watches?r=${refreshSignal}`,
    FALLBACK
  );
  const [showCreate, setShowCreate] = useState(false);

  const loading = data.state === "loading";
  const failed = data.state === "error";

  return (
    <div>
      <PanelHeading
        title="Watches"
        description={
          <>
            A watch re-asks one question - this topic, in these communities - on a schedule and
            caches the answer. Scheduled runs fire from Vercel Cron once deployed. Locally, use{" "}
            <strong className="font-semibold text-white/70">Run now</strong> or{" "}
            <code className="rounded bg-white/[0.06] px-1 font-mono text-[10px]">npm run cron:local</code>.
          </>
        }
        aside={
          <div className="flex gap-2">
            <button type="button" onClick={reload} className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}>
              <ArrowClockwise size={13} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              aria-expanded={showCreate}
              className={`dash-btn-primary !py-1.5 !text-xs ${FOCUS}`}
            >
              <Plus size={13} aria-hidden="true" />
              New watch
            </button>
          </div>
        }
      />

      {showCreate ? (
        <CreateWatch
          onCreated={() => {
            setShowCreate(false);
            reload();
          }}
          onCancel={() => setShowCreate(false)}
        />
      ) : null}

      <div aria-live="polite" aria-busy={loading}>
        {loading ? (
          <Spinner label="Loading watches..." />
        ) : failed ? (
          <Notice
            tone="danger"
            title="Could not load watches"
            action={
              <button type="button" onClick={reload} className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}>
                Try again
              </button>
            }
          >
            The watches endpoint failed. Check that the database migrations (006, 007) have run.
          </Notice>
        ) : !data.databaseReady ? (
          <Notice tone="warn" title="Storage is not configured">
            DATABASE_URL is not set, so watches have nowhere to live.
          </Notice>
        ) : data.watches.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/[0.09] p-5 text-center text-xs text-white/40">
            No watches yet. Search a topic in Discover and choose &ldquo;Watch this search&rdquo;, or
            create one here.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {data.watches.map((watch) => (
              <WatchRow key={watch.id} watch={watch} onChanged={reload} onReconnect={onReconnect} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CreateWatch({ onCreated, onCancel }: { onCreated: () => void; onCancel: () => void }) {
  const id = useId();
  const [topic, setTopic] = useState("");
  const [label, setLabel] = useState("");
  const [selection, setSelection] = useState<CommunitySelection>({ kind: "preset", presetId: "founders" });
  const [interval, setIntervalMinutes] = useState(1440);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = topic.trim();
    if (trimmed.length < 2) {
      setError("A watch needs a topic of at least 2 characters - it re-asks a specific question.");
      return;
    }
    const subreddits = subredditsOf(selection);
    if (subreddits.length === 0) {
      setError("Pick at least one community.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await sendJson("POST", "/api/reddit/watches", {
      label: label.trim() ? label.trim().slice(0, 80) : watchLabel(trimmed, subreddits),
      topic: trimmed,
      subreddits,
      intervalMinutes: interval,
    });
    setBusy(false);
    if (result.ok) onCreated();
    else setError(result.error ?? "Could not create the watch.");
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className="dash-tile mb-4 grid gap-4 p-4 lg:grid-cols-2"
      aria-label="New watch"
    >
      <div className="flex flex-col gap-3">
        <div>
          <label htmlFor={`${id}-topic`} className="dash-label mb-1.5 block">
            Topic (required)
          </label>
          <input
            id={`${id}-topic`}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={120}
            required
            placeholder="e.g. churn in B2B SaaS"
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor={`${id}-label`} className="dash-label mb-1.5 block">
            Name (optional)
          </label>
          <input
            id={`${id}-label`}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={80}
            placeholder="Defaults to the topic and communities"
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor={`${id}-interval`} className="dash-label mb-1.5 block">
            Re-run
          </label>
          <select
            id={`${id}-interval`}
            value={interval}
            onChange={(e) => setIntervalMinutes(Number(e.target.value))}
            className={INPUT}
          >
            {WATCH_INTERVALS.map((i) => (
              <option key={i.minutes} value={i.minutes}>
                {i.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <CommunityPicker value={selection} onChange={setSelection} />
        {error ? (
          <p role="alert" className="text-[11px] text-[#fca5a5]">
            {error}
          </p>
        ) : null}
        <div className="mt-auto flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={`dash-btn-primary !py-1.5 !text-xs ${FOCUS}`}>
            {busy ? "Saving..." : "Save watch"}
          </button>
        </div>
      </div>
    </form>
  );
}

function WatchRow({
  watch,
  onChanged,
  onReconnect,
}: {
  watch: RedditWatch;
  onChanged: () => void;
  onReconnect: () => void;
}) {
  const [busy, setBusy] = useState<null | "toggle" | "run" | "delete">(null);
  const [message, setMessage] = useState<{ tone: "ok" | "warn" | "danger"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [resultsNonce, setResultsNonce] = useState(0);

  const autoDisabled = !watch.enabled && watch.failureCount >= WATCH_FAILURE_LIMIT;
  const failedLast = watch.lastStatus != null && watch.lastStatus !== "ok";

  const toggle = async () => {
    setBusy("toggle");
    setMessage(null);
    const r = await sendJson("PATCH", "/api/reddit/watches", { id: watch.id, enabled: !watch.enabled });
    setBusy(null);
    if (r.ok) onChanged();
    else setMessage({ tone: "danger", text: r.error ?? "Could not update the watch." });
  };

  const runNow = async () => {
    setBusy("run");
    setMessage(null);
    const r = await sendJson<WatchRunResponse>("POST", "/api/reddit/watches/run", { id: watch.id });
    setBusy(null);
    const data = r.data;
    if (data && data.ok) {
      setMessage({
        tone: "ok",
        text: `Ran: ${data.status}, ${data.postsSeen} post${data.postsSeen === 1 ? "" : "s"} seen.`,
      });
      setResultsNonce((n) => n + 1);
      onChanged();
    } else if (data && data.ok === false) {
      setMessage({
        tone: data.state === "rate_limited" ? "warn" : "danger",
        text: `${data.state.replace(/_/g, " ")}${data.reason ? `: ${data.reason}` : ""}`,
      });
      onChanged();
    } else {
      setMessage({ tone: "danger", text: r.error ?? "Could not run the watch." });
    }
  };

  const remove = async () => {
    setBusy("delete");
    const r = await sendJson("DELETE", `/api/reddit/watches?id=${encodeURIComponent(watch.id)}`);
    setBusy(null);
    setConfirmDelete(false);
    if (r.ok) onChanged();
    else setMessage({ tone: "danger", text: r.error ?? "Could not delete the watch." });
  };

  const resultsUrl = `/api/trends/reddit?${new URLSearchParams({
    topic: watch.topic,
    subreddits: watch.subreddits.join(","),
  }).toString()}`;

  return (
    <li className="dash-tile p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-semibold text-white">{watch.label}</p>
          <p className="mt-0.5 text-xs text-white/60">
            &ldquo;{watch.topic}&rdquo; in r/{watch.subreddits.join(", r/")}
          </p>
          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/45">
            <div className="flex gap-1">
              <dt>Runs</dt>
              <dd className="text-white/70">{intervalLabel(watch.intervalMinutes)}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Last run</dt>
              <dd className="text-white/70">{relativeTime(watch.lastRunAt)}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Status</dt>
              <dd className={failedLast ? "text-[var(--status-warn)]" : "text-white/70"}>
                {watch.lastStatus ?? "not run yet"}
              </dd>
            </div>
            <div className="flex gap-1">
              <dt>Failures in a row</dt>
              <dd className={watch.failureCount > 0 ? "text-[var(--status-warn)]" : "text-white/70"}>
                {watch.failureCount}/{WATCH_FAILURE_LIMIT}
              </dd>
            </div>
          </dl>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={watch.enabled}
          aria-label={`${watch.enabled ? "Pause" : "Enable"} watch ${watch.label}`}
          onClick={() => void toggle()}
          disabled={busy !== null}
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${FOCUS} ${
            watch.enabled
              ? "border-[var(--status-ok)]/40 bg-[var(--status-ok)]/30"
              : "border-white/15 bg-white/[0.06]"
          }`}
        >
          <span
            className={`size-3.5 rounded-full bg-white transition-transform ${
              watch.enabled ? "translate-x-[18px]" : "translate-x-[3px]"
            }`}
            aria-hidden="true"
          />
        </button>
      </div>

      {watch.lastError ? (
        <p className="mt-2 rounded-lg border border-[var(--dash-border)] bg-black/40 px-3 py-2 font-mono text-[11px] leading-relaxed text-white/60">
          {watch.lastError}
        </p>
      ) : null}

      {autoDisabled ? (
        <Notice tone="warn" title="Paused automatically" className="mt-3" action={
          watch.lastStatus === "needs_reauth" ? (
            <button type="button" onClick={onReconnect} className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}>
              Reconnect Reddit
            </button>
          ) : undefined
        }>
          This watch failed {WATCH_FAILURE_LIMIT} times in a row and stopped itself so it does not
          get the account rate-limited. Fix the cause shown above, then switch it back on.
        </Notice>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void runNow()}
          disabled={busy !== null}
          className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}
        >
          <Play size={12} weight="fill" aria-hidden="true" />
          {busy === "run" ? "Running..." : "Run now"}
        </button>
        <button
          type="button"
          onClick={() => setShowResults((v) => !v)}
          aria-expanded={showResults}
          className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}
        >
          {showResults ? <EyeSlash size={12} aria-hidden="true" /> : <Eye size={12} aria-hidden="true" />}
          {showResults ? "Hide results" : "View results"}
        </button>
        {confirmDelete ? (
          <span className="inline-flex items-center gap-2">
            <span className="text-[11px] text-white/60">Delete this watch?</span>
            <button
              type="button"
              onClick={() => void remove()}
              disabled={busy !== null}
              className={`dash-btn-ghost dash-btn-danger !py-1.5 !text-xs !text-[#fca5a5] ${FOCUS}`}
            >
              {busy === "delete" ? "Deleting..." : "Delete"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}
            >
              Keep
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className={`dash-btn-ghost dash-btn-danger !py-1.5 !text-xs ${FOCUS}`}
            aria-label={`Delete watch ${watch.label}`}
          >
            <Trash size={12} aria-hidden="true" />
            Delete
          </button>
        )}
        <span role="status" aria-live="polite" className="text-[11px]">
          {message ? (
            <span
              className={
                message.tone === "ok"
                  ? "text-[var(--status-ok)]"
                  : message.tone === "warn"
                    ? "text-[var(--status-warn)]"
                    : "text-[#fca5a5]"
              }
            >
              {message.text}
            </span>
          ) : null}
        </span>
      </div>

      {showResults ? (
        <div className="mt-2 border-t border-[var(--dash-border)] pt-2">
          <p className="mt-2 text-[11px] text-white/40">
            Served from the cache this watch writes. If it has not run in the last two hours,
            this reads Reddit live once.
          </p>
          <TrendResults key={resultsNonce} url={resultsUrl} onReconnect={onReconnect} />
        </div>
      ) : null}
    </li>
  );
}
