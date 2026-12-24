"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowSquareOut,
  CalendarBlank,
  PaperPlaneTilt,
  Warning,
  X,
} from "@phosphor-icons/react";

import { useApiResource } from "@/lib/client/useApiResource";
import {
  DEFAULT_RATE_LIMITS,
  cleanSubreddit,
  sendJson,
  type ComposeDraft,
  type QueueResource,
  type QueueRunResponse,
  type QueuedPost,
  type SubmitResponse,
} from "@/lib/client/reddit";
import { relativeTime } from "@/components/connections/status";
import { FOCUS, INPUT, Notice, PanelHeading, Spinner } from "./shared";

const FALLBACK: QueueResource = {
  state: "loading",
  queue: [],
  stuck: [],
  databaseReady: true,
  limits: DEFAULT_RATE_LIMITS,
};

type Feedback = { tone: "ok" | "warn" | "danger"; text: string; link?: string | null } | null;

/** `datetime-local` wants local time without zone: YYYY-MM-DDTHH:mm. */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

/**
 * Port of the prototype's post form and auto-post toggle.
 *
 * Two honest paths instead of one fake one: "Post now" calls Reddit once,
 * behind a confirm step, and is never retried. "Schedule" only writes a queue
 * row; the cron worker publishes it within our own rate limits.
 */
export function ComposeTab({
  initialDraft,
  canSubmit,
  onReconnect,
}: {
  initialDraft: ComposeDraft | null;
  /** The connection was granted the `submit` scope. */
  canSubmit: boolean;
  onReconnect: () => void;
}) {
  const id = useId();
  const [subreddit, setSubreddit] = useState(initialDraft?.subreddit ?? "");
  const [title, setTitle] = useState(initialDraft?.title ?? "");
  const [body, setBody] = useState(initialDraft?.body ?? "");
  const [flairId, setFlairId] = useState("");
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  const [errors, setErrors] = useState<{ subreddit?: string; title?: string; when?: string }>({});
  const [busy, setBusy] = useState<null | "post" | "schedule">(null);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [queueVersion, setQueueVersion] = useState(0);
  const subRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  // A hand-off from Discover/Ideas lands the user here with context filled
  // in; put the cursor where they need to type next.
  useEffect(() => {
    if (!initialDraft) return;
    if (!initialDraft.subreddit) subRef.current?.focus();
    else titleRef.current?.focus();
  }, [initialDraft]);

  const validate = (forSchedule: boolean): string | null => {
    const next: typeof errors = {};
    const sub = cleanSubreddit(subreddit);
    if (!sub) next.subreddit = "Enter a valid subreddit name, e.g. SideProject.";
    if (!title.trim()) next.title = "A title is required.";
    else if (title.length > 300) next.title = "Reddit titles are limited to 300 characters.";
    if (forSchedule && Number.isNaN(new Date(when).getTime())) {
      next.when = "Pick a date and time.";
    }
    setErrors(next);
    return Object.keys(next).length === 0 ? sub : null;
  };

  const startPost = () => {
    setFeedback(null);
    if (validate(false)) setConfirming(true);
  };

  const postNow = async () => {
    const sub = cleanSubreddit(subreddit);
    setConfirming(false);
    if (!sub) return;
    setBusy("post");
    const r = await sendJson<SubmitResponse>("POST", "/api/reddit/submit", {
      subreddit: sub,
      title: title.trim(),
      body,
      ...(flairId.trim() ? { flairId: flairId.trim() } : {}),
    });
    setBusy(null);
    if (r.ok && r.data) {
      setFeedback({ tone: "ok", text: "Posted to Reddit.", link: r.data.url });
      setTitle("");
      setBody("");
      setFlairId("");
    } else {
      setFeedback({
        tone: "danger",
        text: `${r.error ?? "Posting failed."} Reddit may still have created the post - check r/${sub} before trying again.`,
      });
    }
  };

  const schedule = async () => {
    setFeedback(null);
    const sub = validate(true);
    if (!sub) return;
    setBusy("schedule");
    const scheduledFor = new Date(when);
    const r = await sendJson<{ ok: true; post: QueuedPost; willWaitFor: string | null }>(
      "POST",
      "/api/reddit/queue",
      {
        subreddit: sub,
        title: title.trim(),
        body,
        flairId: flairId.trim() || null,
        // In the past means "next worker tick" - send nothing rather than a stale time.
        ...(scheduledFor.getTime() > Date.now() ? { scheduledFor: scheduledFor.toISOString() } : {}),
      }
    );
    setBusy(null);
    if (r.ok && r.data) {
      setFeedback({
        tone: r.data.willWaitFor ? "warn" : "ok",
        text: r.data.willWaitFor
          ? `Queued, but it will wait: ${r.data.willWaitFor}`
          : `Queued for ${new Date(r.data.post.scheduledFor).toLocaleString()}.`,
      });
      setTitle("");
      setBody("");
      setQueueVersion((v) => v + 1);
    } else {
      setFeedback({ tone: "danger", text: r.error ?? "Could not queue the post." });
    }
  };

  return (
    <div>
      <PanelHeading
        title="Compose & queue"
        description="Write a text post, then publish it now or schedule it. Scheduled posts go out one at a time within the rate limits shown, so a burst can never get the account flagged."
      />

      {!canSubmit ? (
        <Notice
          tone="warn"
          title="Posting permission not granted"
          className="mb-4"
          action={
            <button type="button" onClick={onReconnect} className={`dash-btn-primary !py-1.5 !text-xs ${FOCUS}`}>
              Reconnect with posting
            </button>
          }
        >
          This account was connected without &ldquo;Post on your behalf&rdquo;. You can draft
          here, but Reddit will refuse to publish until you reconnect and grant it.
        </Notice>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-5">
        <form
          className="dash-tile flex flex-col gap-3 p-4 xl:col-span-3"
          onSubmit={(e) => e.preventDefault()}
          noValidate
          aria-label="Compose a Reddit post"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-sub`} label="Subreddit" error={errors.subreddit}>
              <div className="relative">
                <span
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-white/35"
                  aria-hidden="true"
                >
                  r/
                </span>
                <input
                  id={`${id}-sub`}
                  ref={subRef}
                  value={subreddit}
                  onChange={(e) => setSubreddit(e.target.value)}
                  placeholder="SideProject"
                  maxLength={50}
                  required
                  aria-invalid={errors.subreddit ? true : undefined}
                  aria-describedby={errors.subreddit ? `${id}-sub-err` : undefined}
                  className={`${INPUT} pl-7`}
                />
              </div>
            </Field>
            <Field
              id={`${id}-flair`}
              label="Flair ID (optional)"
              hint="Some communities require one. Copy it from the subreddit's flair list."
            >
              <input
                id={`${id}-flair`}
                value={flairId}
                onChange={(e) => setFlairId(e.target.value)}
                maxLength={80}
                aria-describedby={`${id}-flair-hint`}
                className={INPUT}
              />
            </Field>
          </div>

          <Field id={`${id}-title`} label={`Title (${title.length}/300)`} error={errors.title}>
            <input
              id={`${id}-title`}
              ref={titleRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={300}
              required
              placeholder="A specific, honest title"
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? `${id}-title-err` : undefined}
              className={INPUT}
            />
          </Field>

          <Field id={`${id}-body`} label="Body (optional, markdown)">
            <textarea
              id={`${id}-body`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={40000}
              rows={8}
              data-lenis-prevent
              className={`${INPUT} dash-scroll resize-y leading-relaxed`}
            />
          </Field>

          <div className="flex flex-wrap items-end gap-3 border-t border-[var(--dash-border)] pt-3">
            <button
              type="button"
              onClick={startPost}
              disabled={busy !== null}
              className={`dash-btn-primary !py-2 !text-xs ${FOCUS}`}
            >
              <PaperPlaneTilt size={13} weight="fill" aria-hidden="true" />
              {busy === "post" ? "Posting..." : "Post now"}
            </button>
            <span className="pb-2 text-[11px] text-white/35">or</span>
            <Field id={`${id}-when`} label="Schedule for" error={errors.when}>
              <input
                id={`${id}-when`}
                type="datetime-local"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
                aria-invalid={errors.when ? true : undefined}
                className={`${INPUT} [color-scheme:dark]`}
              />
            </Field>
            <button
              type="button"
              onClick={() => void schedule()}
              disabled={busy !== null}
              className={`dash-btn-ghost !py-2 !text-xs ${FOCUS}`}
            >
              <CalendarBlank size={13} aria-hidden="true" />
              {busy === "schedule" ? "Queueing..." : "Schedule"}
            </button>
          </div>
          <p className="text-[11px] text-white/35">
            Post now asks for confirmation first. Posting is irreversible and is never retried
            automatically, because a failed attempt can still have created the post.
          </p>

          <div role="status" aria-live="polite">
            {feedback ? (
              <Notice tone={feedback.tone} onDismiss={() => setFeedback(null)}>
                {feedback.text}
                {feedback.link ? (
                  <>
                    {" "}
                    <a
                      href={feedback.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1 underline ${FOCUS}`}
                    >
                      View on Reddit <ArrowSquareOut size={11} aria-hidden="true" />
                    </a>
                  </>
                ) : null}
              </Notice>
            ) : null}
          </div>
        </form>

        <QueuePanel version={queueVersion} />
      </div>

      {confirming ? (
        <ConfirmPost
          subreddit={cleanSubreddit(subreddit) ?? subreddit}
          title={title.trim()}
          body={body}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void postNow()}
        />
      ) : null}
    </div>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="dash-label mb-1.5 block">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-[11px] text-white/35">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-err`} role="alert" className="mt-1 text-[11px] text-[#fca5a5]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function describeRun(d: QueueRunResponse): NonNullable<Feedback> {
  switch (d.outcome) {
    case "nothing_due":
      return { tone: "ok", text: "Nothing is due yet." };
    case "posted":
      return {
        tone: "ok",
        text: `Posted "${d.post.title}" to r/${d.post.subreddit}.`,
        link: d.post.providerUrl,
      };
    case "rate_limited":
      return {
        tone: "warn",
        text: `Held by our rate limits${d.waitMinutes ? ` - next slot in about ${d.waitMinutes} min` : ""}. ${d.reason}`,
      };
    case "deferred":
      return {
        tone: "warn",
        text: `Nothing was sent; "${d.post.title}" went back in the queue. ${d.reason}`,
      };
    case "failed":
      return {
        tone: "danger",
        text: `Publishing "${d.post.title}" failed (${d.state.replace(/_/g, " ")}): ${d.reason}. It will not be retried - check Reddit before re-queueing.`,
      };
  }
}

function QueuePanel({ version }: { version: number }) {
  const { data, reload } = useApiResource<QueueResource>(`/api/reddit/queue?r=${version}`, FALLBACK);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<Feedback>(null);

  const limits = data.limits ?? DEFAULT_RATE_LIMITS;
  const loading = data.state === "loading";
  const failed = data.state === "error";
  const queue = data.queue ?? [];
  const stuck = data.stuck ?? [];
  const live = queue.filter((p) => p.status === "queued" || p.status === "claimed");
  const history = queue.filter((p) => p.status !== "queued" && p.status !== "claimed").slice(0, 8);

  const cancel = async (post: QueuedPost) => {
    setBusy(post.id);
    setMessage(null);
    const r = await sendJson("DELETE", `/api/reddit/queue?id=${encodeURIComponent(post.id)}`);
    setBusy(null);
    if (r.ok) reload();
    else setMessage({ tone: "danger", text: r.error ?? "Could not cancel that post." });
  };

  const publishNext = async () => {
    setBusy("run");
    setMessage(null);
    const r = await sendJson<QueueRunResponse>("POST", "/api/reddit/queue/run");
    setBusy(null);
    const d = r.data;
    if (!d || typeof d.outcome !== "string") {
      setMessage({ tone: "danger", text: r.error ?? "Could not run the publisher." });
      return;
    }
    setMessage(describeRun(d));
    reload();
  };

  return (
    <section className="dash-tile flex flex-col p-4 xl:col-span-2" aria-label="Post queue">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="dash-label">Queue</h4>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={reload}
            aria-label="Refresh queue"
            className={`dash-btn-ghost !px-2 !py-1.5 !text-xs ${FOCUS}`}
          >
            <ArrowClockwise size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => void publishNext()}
            disabled={busy !== null || loading || failed}
            className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}
          >
            {busy === "run" ? "Publishing..." : "Publish next due now"}
          </button>
        </div>
      </div>

      <ul className="mb-3 grid grid-cols-3 gap-2 text-center" aria-label="Posting rate limits">
        <li className="rounded-lg border border-white/[0.06] p-2">
          <p className="font-display text-base font-semibold text-white">{limits.minMinutesBetweenPosts} min</p>
          <p className="text-[10px] leading-tight text-white/45">between any posts</p>
        </li>
        <li className="rounded-lg border border-white/[0.06] p-2">
          <p className="font-display text-base font-semibold text-white">{limits.minMinutesPerSubreddit} min</p>
          <p className="text-[10px] leading-tight text-white/45">per subreddit</p>
        </li>
        <li className="rounded-lg border border-white/[0.06] p-2">
          <p className="font-display text-base font-semibold text-white">{limits.maxPerDay}</p>
          <p className="text-[10px] leading-tight text-white/45">posts per 24h</p>
        </li>
      </ul>

      <div role="status" aria-live="polite">
        {message ? (
          <Notice tone={message.tone} className="mb-3" onDismiss={() => setMessage(null)}>
            {message.text}
            {message.link ? (
              <>
                {" "}
                <a href={message.link} target="_blank" rel="noopener noreferrer" className={`underline ${FOCUS}`}>
                  View on Reddit
                </a>
              </>
            ) : null}
          </Notice>
        ) : null}
      </div>

      {loading ? (
        <Spinner label="Loading queue..." />
      ) : failed ? (
        <Notice tone="danger" title="Could not load the queue">
          The queue endpoint failed. Check that migration 006 has run.
        </Notice>
      ) : !data.databaseReady ? (
        <Notice tone="warn" title="Storage is not configured">
          DATABASE_URL is not set, so posts cannot be queued.
        </Notice>
      ) : (
        <>
          {stuck.length > 0 ? (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-[var(--status-danger)]/30 bg-[var(--status-danger)]/[0.08] p-3"
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Warning size={14} weight="fill" className="text-[var(--status-danger)]" aria-hidden="true" />
                {stuck.length} post{stuck.length === 1 ? "" : "s"} in an unknown state
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-white/65">
                The publisher started sending these and never confirmed, so they may or may not be
                on Reddit. Check Reddit manually before re-queueing. Nothing retries them
                automatically.
              </p>
              <ul className="mt-2 flex flex-col gap-1 text-[11px] text-white/75">
                {stuck.map((p) => (
                  <li key={p.id}>
                    r/{p.subreddit}: &ldquo;{p.title}&rdquo;
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {live.length === 0 ? (
            <p className="rounded-lg border border-dashed border-white/[0.09] p-4 text-center text-xs text-white/40">
              Nothing queued.
            </p>
          ) : (
            <ul
              className="dash-scroll -mr-2 flex max-h-[360px] flex-col gap-2 overflow-y-auto pr-2"
              data-lenis-prevent
            >
              {live.map((p) => (
                <li key={p.id} className="rounded-lg border border-white/[0.06] p-2.5">
                  <p className="truncate text-xs font-medium text-white">{p.title}</p>
                  <p className="mt-0.5 text-[11px] text-white/45">
                    r/{p.subreddit} - {p.status === "claimed" ? "sending" : `due ${relativeTime(p.scheduledFor)}`}
                  </p>
                  {p.lastError ? <p className="mt-1 text-[11px] text-[var(--status-warn)]">{p.lastError}</p> : null}
                  {p.status === "queued" ? (
                    <button
                      type="button"
                      onClick={() => void cancel(p)}
                      disabled={busy !== null}
                      aria-label={`Cancel queued post ${p.title}`}
                      className={`mt-1.5 inline-flex items-center gap-1 rounded text-[11px] text-white/55 hover:text-[#fca5a5] ${FOCUS}`}
                    >
                      <X size={10} aria-hidden="true" />
                      {busy === p.id ? "Cancelling..." : "Cancel"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {history.length > 0 ? (
            <details className="mt-3">
              <summary className={`cursor-pointer text-[11px] text-white/50 hover:text-white ${FOCUS}`}>
                Recent history ({history.length})
              </summary>
              <ul className="mt-2 flex flex-col gap-1.5">
                {history.map((p) => (
                  <li key={p.id} className="text-[11px] text-white/55">
                    <span
                      className={
                        p.status === "posted"
                          ? "text-[var(--status-ok)]"
                          : p.status === "failed"
                            ? "text-[#fca5a5]"
                            : "text-white/40"
                      }
                    >
                      {p.status}
                    </span>{" "}
                    r/{p.subreddit}:{" "}
                    {p.providerUrl ? (
                      <a href={p.providerUrl} target="_blank" rel="noopener noreferrer" className={`underline ${FOCUS}`}>
                        {p.title}
                      </a>
                    ) : (
                      p.title
                    )}
                    {p.status === "failed" && p.lastError ? ` - ${p.lastError}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

function ConfirmPost({
  subreddit,
  title,
  body,
  onCancel,
  onConfirm,
}: {
  subreddit: string;
  title: string;
  body: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Default focus on the SAFE choice for an irreversible action.
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reddit-confirm-title"
        aria-describedby="reddit-confirm-desc"
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121212] p-5"
      >
        <h2 id="reddit-confirm-title" className="font-display text-base font-semibold text-white">
          Post to r/{subreddit} now?
        </h2>
        <p id="reddit-confirm-desc" className="mt-1.5 text-sm leading-relaxed text-white/55">
          This publishes publicly under your Reddit account straight away. It cannot be undone
          from here and is not retried if it fails, because a failed attempt may still have posted.
        </p>
        <div
          className="dash-scroll mt-4 max-h-48 overflow-y-auto rounded-lg border border-[var(--dash-border)] bg-black/30 p-3"
          data-lenis-prevent
        >
          <p className="text-sm font-semibold text-white">{title}</p>
          {body ? <p className="mt-1.5 whitespace-pre-wrap text-xs text-white/60">{body}</p> : null}
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={cancelRef} type="button" onClick={onCancel} className={`dash-btn-ghost justify-center ${FOCUS}`}>
            Keep editing
          </button>
          <button type="button" onClick={onConfirm} className={`dash-btn-primary justify-center ${FOCUS}`}>
            <PaperPlaneTilt size={14} weight="fill" aria-hidden="true" />
            Publish now
          </button>
        </div>
      </div>
    </div>
  );
}
