"use client";

import { useId, type ReactNode } from "react";
import {
  ArrowSquareOut,
  ChatCircle,
  ArrowFatUp,
  PencilSimpleLine,
  Target,
} from "@phosphor-icons/react";

import { useApiResource } from "@/lib/client/useApiResource";
import {
  SENTIMENT_META,
  absolutePermalink,
  compactNumber,
  detectSentiment,
  type RedditPainSignal,
  type RedditTopPost,
  type RedditTrendsOk,
  type RedditTrendsResponse,
} from "@/lib/client/reddit";
import { relativeTime } from "@/components/connections/status";
import { BarChart } from "@/components/viz/BarChart";
import {
  FOCUS,
  KeywordList,
  MiniStat,
  Notice,
  PainSignalList,
  SentimentBreakdown,
  Spinner,
} from "./shared";

const LOADING: RedditTrendsResponse = { state: "loading" };

/**
 * Renders GET /api/trends/reddit for one query, in every state it can answer.
 *
 * Mounted only once the user has actually searched (or asked to view a
 * watch's results) - the route itself refuses to read Reddit without a topic,
 * and this component never asks it to.
 */
export function TrendResults({
  url,
  onDraftFromPost,
  onDraftFromSignal,
  onReconnect,
  actions,
}: {
  url: string;
  onDraftFromPost?: (post: RedditTopPost) => void;
  onDraftFromSignal?: (
    signal: RedditPainSignal,
    post: RedditPainSignal["posts"][number]
  ) => void;
  onReconnect?: () => void;
  /** Extra controls shown above the results when the search succeeded. */
  actions?: (data: RedditTrendsOk) => ReactNode;
}) {
  const { data, reload } = useApiResource<RedditTrendsResponse>(url, LOADING);

  return (
    <div className="mt-4">
      <p role="status" aria-live="polite" className="sr-only">
        {statusLine(data)}
      </p>
      <Body
        data={data}
        reload={reload}
        onDraftFromPost={onDraftFromPost}
        onDraftFromSignal={onDraftFromSignal}
        onReconnect={onReconnect}
        actions={actions}
      />
    </div>
  );
}

function statusLine(data: RedditTrendsResponse): string {
  switch (data.state) {
    case "loading":
      return "Searching Reddit.";
    case "ok":
      return `Loaded ${data.snapshot.totals.posts} posts about ${data.topic ?? "this topic"}.`;
    case "no_results":
      return "No posts matched that topic.";
    default:
      return "Search finished with a problem. Details below.";
  }
}

function Body({
  data,
  reload,
  onDraftFromPost,
  onDraftFromSignal,
  onReconnect,
  actions,
}: {
  data: RedditTrendsResponse;
  reload: () => void;
  onDraftFromPost?: (post: RedditTopPost) => void;
  onDraftFromSignal?: (
    signal: RedditPainSignal,
    post: RedditPainSignal["posts"][number]
  ) => void;
  onReconnect?: () => void;
  actions?: (data: RedditTrendsOk) => ReactNode;
}) {
  const retry = (
    <button type="button" onClick={reload} className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}>
      Try again
    </button>
  );
  const reconnect = onReconnect ? (
    <button type="button" onClick={onReconnect} className={`dash-btn-primary !py-1.5 !text-xs ${FOCUS}`}>
      Reconnect Reddit
    </button>
  ) : null;

  switch (data.state) {
    case "loading":
      return <Spinner label="Searching Reddit for that topic..." />;
    case "error":
      return (
        <Notice tone="danger" title="Could not load results" action={retry}>
          The trends endpoint failed or is unreachable. Details are in the server log.
        </Notice>
      );
    case "awaiting_topic":
      return <Notice tone="info">{data.reason}</Notice>;
    case "bad_request":
      return <Notice tone="warn" title="Check the communities">{data.reason}</Notice>;
    case "not_configured":
      return (
        <Notice tone="warn" title="Storage is not configured">
          {data.reason} Results are cached in the database, so searching needs it.
        </Notice>
      );
    case "not_connected":
      return (
        <Notice tone="warn" title="Reddit is not connected">
          Connect a Reddit account above, then search again.
        </Notice>
      );
    case "needs_reauth":
      return (
        <Notice tone="danger" title="Reddit access needs renewing" action={reconnect}>
          The stored token no longer works - usually because access was revoked on Reddit.
        </Notice>
      );
    case "needs_scope":
      return (
        <Notice tone="warn" title="Missing permission" action={reconnect}>
          {data.reason} Reconnect and tick it on the consent screen.
        </Notice>
      );
    case "no_results":
      return (
        <Notice tone="info" title="Nothing matched that topic">
          The search ran across r/{data.subreddits.join(", r/")} and came back empty. Try a
          broader phrase, fewer quotes, or different communities.
        </Notice>
      );
    case "rate_limited":
      return (
        <Notice tone="warn" title="Reddit is rate limiting us" action={retry}>
          {data.retryAfterSeconds
            ? `Try again in about ${Math.ceil(data.retryAfterSeconds / 60)} min.`
            : "Try again in a few minutes."}{" "}
          Cached searches keep working.
        </Notice>
      );
    case "api_error":
      return (
        <Notice tone="danger" title="Reddit returned an error" action={retry}>
          <span className="font-mono text-[11px]">{data.reason}</span>
        </Notice>
      );
    case "ok":
      return (
        <OkView
          data={data}
          onDraftFromPost={onDraftFromPost}
          onDraftFromSignal={onDraftFromSignal}
          actions={actions}
        />
      );
  }
}

function OkView({
  data,
  onDraftFromPost,
  onDraftFromSignal,
  actions,
}: {
  data: RedditTrendsOk;
  onDraftFromPost?: (post: RedditTopPost) => void;
  onDraftFromSignal?: (
    signal: RedditPainSignal,
    post: RedditPainSignal["posts"][number]
  ) => void;
  actions?: (data: RedditTrendsOk) => ReactNode;
}) {
  const { snapshot } = data;
  const uid = useId();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-white/45">
          {data.cached ? "From cache" : "Fresh from Reddit"}, fetched{" "}
          {relativeTime(data.fetchedAt)} across r/{data.subreddits.join(", r/")}
          {data.rateLimit?.remaining != null
            ? ` - ${Math.floor(data.rateLimit.remaining)} API requests left this window`
            : ""}
          .
        </p>
        {actions ? <div className="flex flex-wrap gap-2">{actions(data)}</div> : null}
      </div>

      {data.thinSample ? (
        <Notice tone="warn" title="Thin sample">
          Fewer than five posts matched, so the numbers below are anecdotes, not a trend.
        </Notice>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <MiniStat
          label="Posts analysed"
          value={snapshot.totals.posts.toLocaleString()}
          hint={snapshot.window ? `since ${relativeTime(snapshot.window.from)}` : undefined}
        />
        <MiniStat label="Median score" value={compactNumber(snapshot.medians.score)} />
        <MiniStat label="Median comments" value={compactNumber(snapshot.medians.comments)} />
        <MiniStat
          label="Comments / upvote"
          value={snapshot.engagementRatio == null ? "--" : snapshot.engagementRatio.toFixed(2)}
          hint="High means debate"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <section className="dash-tile p-4 xl:col-span-3" aria-labelledby={`${uid}-posts`}>
          <h4 id={`${uid}-posts`} className="dash-label mb-3">
            Top posts
          </h4>
          <ul
            className="dash-scroll -mr-2 flex max-h-[560px] flex-col gap-2 overflow-y-auto pr-2"
            data-lenis-prevent
          >
            {data.topPosts.map((post) => (
              <PostRow key={post.id} post={post} onDraft={onDraftFromPost} />
            ))}
          </ul>
        </section>

        <div className="flex flex-col gap-4 xl:col-span-2">
          <section className="dash-tile p-4" aria-labelledby={`${uid}-sentiment`}>
            <h4 id={`${uid}-sentiment`} className="dash-label mb-3">
              Sentiment
            </h4>
            <SentimentBreakdown sentiment={data.sentiment} />
          </section>

          <section className="dash-tile p-4" aria-labelledby={`${uid}-keywords`}>
            <h4 id={`${uid}-keywords`} className="dash-label mb-3">
              Top keywords
            </h4>
            <KeywordList keywords={data.keywords} />
          </section>

          {snapshot.subreddits.length > 1 ? (
            <section className="dash-tile p-4" aria-labelledby={`${uid}-subs`}>
              <h4 id={`${uid}-subs`} className="dash-label mb-3">
                Where it is discussed
              </h4>
              <BarChart
                bars={snapshot.subreddits.slice(0, 6).map((s) => ({
                  label: `r/${s.subreddit}`,
                  value: s.posts,
                }))}
                valueFormat={(n) => `${n} posts`}
              />
            </section>
          ) : null}
        </div>
      </div>

      <section className="dash-tile p-4" aria-labelledby={`${uid}-pain`}>
        <h4 id={`${uid}-pain`} className="dash-label mb-1">
          Pain signals
        </h4>
        <p className="mb-3 text-[11px] text-white/40">
          Sentences where people describe a problem in their own words. Each links to its source.
        </p>
        <PainSignalList signals={data.painSignals} onDraft={onDraftFromSignal} />
      </section>

      {data.benchmark ? <Benchmark benchmark={data.benchmark} /> : null}
    </div>
  );
}

function PostRow({
  post,
  onDraft,
}: {
  post: RedditTopPost;
  onDraft?: (post: RedditTopPost) => void;
}) {
  const sentiment = detectSentiment(`${post.title} ${post.excerpt}`);
  const meta = SENTIMENT_META[sentiment];
  return (
    <li className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
      <a
        href={absolutePermalink(post.permalink)}
        target="_blank"
        rel="noopener noreferrer"
        className={`group inline-flex items-start gap-1.5 text-[13px] font-medium leading-snug text-white/90 hover:text-white ${FOCUS}`}
      >
        <span>{post.title}</span>
        <ArrowSquareOut
          size={12}
          className="mt-0.5 shrink-0 text-white/35 group-hover:text-white/70"
          aria-hidden="true"
        />
        <span className="sr-only">(opens Reddit in a new tab)</span>
      </a>
      {post.excerpt ? (
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/45">{post.excerpt}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/50">
        <span className="text-white/70">r/{post.subreddit}</span>
        <span className="inline-flex items-center gap-1 tabular-nums">
          <ArrowFatUp size={11} aria-hidden="true" />
          {compactNumber(post.score)}
          <span className="sr-only">points</span>
        </span>
        <span className="inline-flex items-center gap-1 tabular-nums">
          <ChatCircle size={11} aria-hidden="true" />
          {compactNumber(post.comments)}
          <span className="sr-only">comments</span>
        </span>
        <span>{relativeTime(post.createdAt)}</span>
        <span className="inline-flex items-center gap-1">
          <span className="size-1.5 rounded-full" style={{ background: meta.color }} aria-hidden="true" />
          {meta.label}
        </span>
        {post.flair ? (
          <span className="rounded border border-white/10 px-1.5 py-px text-[10px]">{post.flair}</span>
        ) : null}
        {onDraft ? (
          <button
            type="button"
            onClick={() => onDraft(post)}
            className={`ml-auto inline-flex items-center gap-1 rounded text-white/60 hover:text-white ${FOCUS}`}
          >
            <PencilSimpleLine size={11} aria-hidden="true" />
            Draft a post about this
          </button>
        ) : null}
      </div>
    </li>
  );
}

function Benchmark({ benchmark }: { benchmark: NonNullable<RedditTrendsOk["benchmark"]> }) {
  const uid = useId();
  const verdict =
    benchmark.yourPosts === 0
      ? "You have no posts of your own to compare yet, so these are the numbers to aim for."
      : benchmark.scoreIndex == null
        ? "Not enough data to compare your posts with this community."
        : benchmark.scoreIndex >= 1
          ? `Your posts score ${benchmark.scoreIndex.toFixed(1)}x the community median.`
          : `Your posts score ${benchmark.scoreIndex.toFixed(2)}x the community median.`;

  return (
    <section className="dash-tile p-4" aria-labelledby={`${uid}-bench`}>
      <div className="flex items-start gap-3">
        <span className="dash-icon-chip" aria-hidden="true">
          <Target size={16} weight="fill" />
        </span>
        <div className="min-w-0">
          <h4 id={`${uid}-bench`} className="font-display text-sm font-semibold text-white">
            Benchmark: you vs this conversation
          </h4>
          <p className="mt-1 text-xs text-[var(--dash-body)]">{verdict}</p>
          <p className="mt-1 text-[11px] text-white/35">Sample: {benchmark.basis}.</p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          ["Your posts", benchmark.yourPosts.toLocaleString()],
          ["Your median score", compactNumber(benchmark.yourMedianScore)],
          ["Community median", compactNumber(benchmark.communityMedianScore)],
          [
            "Comments: you / them",
            `${compactNumber(benchmark.yourMedianComments)} / ${compactNumber(benchmark.communityMedianComments)}`,
          ],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-white/[0.06] p-2.5">
            <dt className="dash-label">{label}</dt>
            <dd className="mt-1 font-display text-lg font-semibold tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
