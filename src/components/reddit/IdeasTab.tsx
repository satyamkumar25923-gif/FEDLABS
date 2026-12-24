"use client";

import { useId, useRef, useState } from "react";
import { ArrowSquareOut, Lightbulb, PencilSimpleLine, Sparkle } from "@phosphor-icons/react";

import {
  absolutePermalink,
  sendJson,
  type CommunitySelection,
  type ComposeDraft,
  type RedditIdea,
  type RedditIdeasResponse,
} from "@/lib/client/reddit";
import {
  CommunityPicker,
  FOCUS,
  INPUT,
  KeywordList,
  Notice,
  PainSignalList,
  PanelHeading,
  SentimentBreakdown,
  Spinner,
} from "./shared";

type RunState =
  | { kind: "idle" }
  | { kind: "running"; topic: string }
  | { kind: "done"; response: RedditIdeasResponse }
  | { kind: "failed"; message: string };

const CONFIDENCE: Record<RedditIdea["confidence"], { label: string; color: string }> = {
  high: { label: "High confidence", color: "var(--status-ok)" },
  medium: { label: "Medium confidence", color: "var(--status-warn)" },
  low: { label: "Low confidence", color: "var(--status-idle)" },
};

/**
 * Port of the prototype's "AI Startup Idea Finder", minus the parts that made
 * it unsafe: there are no credential fields (the connected Reddit account is
 * used server-side, and any AI key lives in server env), and no browser timer
 * (recurring runs are Watches). Every idea must cite the posts it came from.
 */
export function IdeasTab({
  onDraft,
  onReconnect,
}: {
  onDraft: (draft: ComposeDraft) => void;
  onReconnect: () => void;
}) {
  const id = useId();
  const [topic, setTopic] = useState("");
  const [selection, setSelection] = useState<CommunitySelection>({
    kind: "preset",
    presetId: "founders",
  });
  const [topicError, setTopicError] = useState<string | null>(null);
  const [run, setRun] = useState<RunState>({ kind: "idle" });
  const runId = useRef(0);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = topic.trim();
    if (trimmed.length < 2) {
      setTopicError("Enter a topic of at least 2 characters.");
      return;
    }
    setTopicError(null);
    const mine = ++runId.current;
    setRun({ kind: "running", topic: trimmed });

    const body =
      selection.kind === "custom"
        ? { topic: trimmed, subreddits: selection.subreddits }
        : { topic: trimmed, preset: selection.presetId };
    const result = await sendJson<RedditIdeasResponse>("POST", "/api/reddit/ideas", body);

    // A newer run superseded this one; drop the stale answer.
    if (mine !== runId.current) return;

    if (result.data && typeof result.data.state === "string") {
      setRun({ kind: "done", response: result.data });
    } else {
      setRun({ kind: "failed", message: result.error ?? "The idea finder failed." });
    }
  };

  return (
    <div>
      <PanelHeading
        title="Startup idea finder"
        description="Reads what people complain about in the communities you pick, then proposes ideas that answer those complaints. Every idea links to the posts it is built on, so you can check the evidence yourself."
      />

      <form
        onSubmit={(e) => void submit(e)}
        noValidate
        className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
      >
        <div>
          <label htmlFor={`${id}-topic`} className="dash-label mb-2 block">
            Problem space <span className="normal-case tracking-normal text-white/35">(required)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={`${id}-topic`}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. freelancers getting paid, student budgeting"
              maxLength={120}
              required
              aria-invalid={topicError ? true : undefined}
              aria-describedby={topicError ? `${id}-err` : undefined}
              className={`${INPUT} min-w-0 flex-1`}
            />
            <button
              type="submit"
              disabled={run.kind === "running"}
              className={`dash-btn-primary !py-2 !text-xs ${FOCUS}`}
            >
              <Sparkle size={13} weight="fill" aria-hidden="true" />
              {run.kind === "running" ? "Finding ideas..." : "Find ideas"}
            </button>
          </div>
          {topicError ? (
            <p id={`${id}-err`} role="alert" className="mt-1.5 text-[11px] text-[#fca5a5]">
              {topicError}
            </p>
          ) : null}
          <p className="mt-2 text-[11px] text-white/35">
            Uses your connected Reddit account. AI analysis runs on the server only when an AI
            key is configured there - you never paste keys into this page.
          </p>
        </div>
        <CommunityPicker value={selection} onChange={setSelection} disabled={run.kind === "running"} />
      </form>

      <div className="mt-4" aria-live="polite" aria-busy={run.kind === "running"}>
        {run.kind === "idle" ? (
          <p className="rounded-xl border border-dashed border-white/[0.09] p-5 text-center text-xs text-white/40">
            Ideas appear here. Nothing runs until you ask.
          </p>
        ) : run.kind === "running" ? (
          <Spinner label={`Reading Reddit about "${run.topic}" and looking for unmet needs...`} />
        ) : run.kind === "failed" ? (
          <Notice tone="danger" title="The idea finder could not run">
            {run.message}
          </Notice>
        ) : (
          <IdeasResult response={run.response} onDraft={onDraft} onReconnect={onReconnect} />
        )}
      </div>
    </div>
  );
}

function IdeasResult({
  response,
  onDraft,
  onReconnect,
}: {
  response: RedditIdeasResponse;
  onDraft: (draft: ComposeDraft) => void;
  onReconnect: () => void;
}) {
  const reconnect = (
    <button type="button" onClick={onReconnect} className={`dash-btn-primary !py-1.5 !text-xs ${FOCUS}`}>
      Reconnect Reddit
    </button>
  );

  switch (response.state) {
    case "not_configured":
      return (
        <Notice tone="warn" title="Not configured">
          {response.reason ?? "The server is missing configuration needed for this feature."}
        </Notice>
      );
    case "not_connected":
      return (
        <Notice tone="warn" title="Reddit is not connected">
          Connect a Reddit account above first.
        </Notice>
      );
    case "needs_reauth":
      return (
        <Notice tone="danger" title="Reddit access needs renewing" action={reconnect}>
          {response.reason ?? "The stored token no longer works."}
        </Notice>
      );
    case "needs_scope":
      return (
        <Notice tone="warn" title="Missing permission" action={reconnect}>
          {response.reason ??
            `This needs the "${response.missingScope ?? "read"}" permission, which was not granted.`}
        </Notice>
      );
    case "bad_request":
      return (
        <Notice tone="warn" title="Check the topic and communities">
          {response.reason ?? "The request was not valid."}
        </Notice>
      );
    case "error":
      return (
        <Notice tone="danger" title="The idea finder failed">
          {response.reason ?? "Details are in the server log."}
        </Notice>
      );
    case "rate_limited":
      return (
        <Notice tone="warn" title="Rate limited">
          {response.reason ?? "Reddit or the AI provider is rate limiting us. Try again in a few minutes."}
        </Notice>
      );
    case "api_error":
      return (
        <Notice tone="danger" title="Something upstream failed">
          <span className="font-mono text-[11px]">{response.reason ?? "Unknown error."}</span>
        </Notice>
      );
    case "ok":
    case "thin_sample":
      break;
  }

  const ideas = response.ideas ?? [];
  const pain = response.painSignals ?? [];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[11px] text-white/45">
        Analysed {response.postsAnalysed ?? 0} posts
        {response.topic ? ` about "${response.topic}"` : ""}
        {response.subreddits?.length ? ` across r/${response.subreddits.join(", r/")}` : ""}
        {response.cached ? " (from cache)" : ""}.
      </p>

      {response.state === "thin_sample" ? (
        <Notice tone="warn" title="Thin sample">
          {response.reason ??
            "Too few posts matched to support confident ideas. Broaden the topic or add communities."}
        </Notice>
      ) : null}

      {response.ai === "none" ? (
        <Notice tone="info" title="No AI key is configured">
          The server has no AI provider key, so no ideas were generated. Below are the raw pain
          signals - the same evidence an AI would have worked from. Add a key to the server
          environment to enable idea generation.
        </Notice>
      ) : null}

      {response.aiError ? (
        <Notice tone="warn" title="AI call failed, showing analysis only">
          <span className="font-mono text-[11px]">{response.aiError}</span>
        </Notice>
      ) : null}

      {ideas.length > 0 ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {ideas.map((idea, i) => (
            <IdeaCard key={`${idea.title}-${i}`} idea={idea} onDraft={onDraft} />
          ))}
        </ul>
      ) : response.ai !== "none" && !response.aiError ? (
        <p className="text-xs text-white/45">No ideas came back for this sample.</p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="dash-tile p-4 xl:col-span-2" aria-label="Pain signals">
          <h4 className="dash-label mb-3">Pain signals</h4>
          <PainSignalList
            signals={pain}
            onDraft={(signal, post) =>
              onDraft({
                subreddit: post.subreddit,
                title: "",
                body: `People in r/${post.subreddit} say: "${post.excerpt}"\n(${signal.label} - ${absolutePermalink(post.permalink)})\n\n`,
              })
            }
          />
        </section>
        <div className="flex flex-col gap-4">
          {response.sentiment && response.sentiment.length > 0 ? (
            <section className="dash-tile p-4" aria-label="Sentiment">
              <h4 className="dash-label mb-3">Sentiment</h4>
              <SentimentBreakdown sentiment={response.sentiment} />
            </section>
          ) : null}
          {response.keywords && response.keywords.length > 0 ? (
            <section className="dash-tile p-4" aria-label="Keywords">
              <h4 className="dash-label mb-3">Keywords</h4>
              <KeywordList keywords={response.keywords} />
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function IdeaCard({ idea, onDraft }: { idea: RedditIdea; onDraft: (draft: ComposeDraft) => void }) {
  const confidence = CONFIDENCE[idea.confidence] ?? CONFIDENCE.low;
  return (
    <li className="dash-tile flex flex-col p-4">
      <div className="flex items-start gap-3">
        <span className="dash-icon-chip !size-8" aria-hidden="true">
          <Lightbulb size={15} weight="fill" />
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="font-display text-sm font-semibold leading-snug text-white">{idea.title}</h4>
          <span
            className="dash-status-pill mt-1.5 !text-[10px]"
            style={{ "--pill-color": confidence.color } as React.CSSProperties}
          >
            {confidence.label}
          </span>
        </div>
      </div>

      <dl className="mt-3 flex flex-col gap-2 text-xs leading-relaxed">
        <div>
          <dt className="dash-label">Problem</dt>
          <dd className="text-white/75">{idea.problem}</dd>
        </div>
        <div>
          <dt className="dash-label">Solution</dt>
          <dd className="text-white/75">{idea.solution}</dd>
        </div>
        <div>
          <dt className="dash-label">Who it is for</dt>
          <dd className="text-white/75">{idea.audience}</dd>
        </div>
      </dl>

      <div className="mt-3">
        <p className="dash-label mb-1.5">Evidence ({idea.evidence.length})</p>
        {idea.evidence.length === 0 ? (
          <p className="text-[11px] text-[var(--status-warn)]">
            No cited posts - treat this idea as unsupported.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {idea.evidence.map((e) => (
              <li key={e.postId}>
                {e.title ? (
                  <p className="truncate text-[11px] font-medium text-white/80">
                    {e.subreddit ? `r/${e.subreddit}: ` : ""}
                    {e.title}
                  </p>
                ) : null}
                <a
                  href={absolutePermalink(e.permalink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`group flex items-start gap-1.5 rounded text-[11px] leading-relaxed text-white/60 hover:text-white ${FOCUS}`}
                >
                  <span className="line-clamp-2">&ldquo;{e.excerpt}&rdquo;</span>
                  <ArrowSquareOut size={11} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span className="sr-only">(opens the source post on Reddit in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-auto pt-3">
        <button
          type="button"
          onClick={() =>
            onDraft({
              subreddit: "",
              title: idea.title,
              body: `**Problem:** ${idea.problem}\n\n**Idea:** ${idea.solution}\n\n**Who it is for:** ${idea.audience}\n\nWould you use something like this? What would make it a must-have?`,
            })
          }
          className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}
        >
          <PencilSimpleLine size={12} aria-hidden="true" />
          Draft a post from this idea
        </button>
      </div>
    </li>
  );
}
