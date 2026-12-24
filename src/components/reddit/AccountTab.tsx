"use client";

import { useState } from "react";
import { ArrowClockwise, ArrowSquareOut, ArrowFatUp, ChatCircle } from "@phosphor-icons/react";

import { useApiResource } from "@/lib/client/useApiResource";
import {
  absolutePermalink,
  compactNumber,
  type RedditOverview,
  type RedditOverviewOk,
} from "@/lib/client/reddit";
import { relativeTime } from "@/components/connections/status";
import { BarChart } from "@/components/viz/BarChart";
import { FOCUS, MiniStat, Notice, PanelHeading, Spinner } from "./shared";

const LOADING: RedditOverview = { state: "loading" };

/** The connected account's profile, karma and recent posts. */
export function AccountTab({ onReconnect }: { onReconnect: () => void }) {
  // 0 = normal (cached) read. Bumping it asks the route to bypass its cache.
  const [refreshNonce, setRefreshNonce] = useState(0);
  const url =
    refreshNonce === 0 ? "/api/reddit/overview" : `/api/reddit/overview?refresh=1&n=${refreshNonce}`;
  const { data, reload } = useApiResource<RedditOverview>(url, LOADING);

  const reconnect = (
    <button type="button" onClick={onReconnect} className={`dash-btn-primary !py-1.5 !text-xs ${FOCUS}`}>
      Reconnect Reddit
    </button>
  );
  const retry = (
    <button type="button" onClick={reload} className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}>
      Try again
    </button>
  );

  let body: React.ReactNode;
  switch (data.state) {
    case "loading":
      body = <Spinner label="Reading your Reddit account..." />;
      break;
    case "error":
      body = (
        <Notice tone="danger" title="Could not load the account overview" action={retry}>
          {data.reason ?? "The overview endpoint failed or is unreachable."}
        </Notice>
      );
      break;
    case "not_configured":
      body = <Notice tone="warn" title="Not configured">{data.reason ?? "Storage is not configured."}</Notice>;
      break;
    case "not_connected":
      body = <Notice tone="warn" title="Reddit is not connected">Connect an account above.</Notice>;
      break;
    case "needs_reauth":
      body = (
        <Notice tone="danger" title="Reddit access needs renewing" action={reconnect}>
          {data.reason ?? "The stored token no longer works."}
        </Notice>
      );
      break;
    case "needs_scope":
      body = (
        <Notice tone="warn" title="Missing permission" action={reconnect}>
          {data.reason ?? `This needs the "${data.missingScope ?? "identity"}" permission.`}
        </Notice>
      );
      break;
    case "rate_limited":
      body = (
        <Notice tone="warn" title="Rate limited" action={retry}>
          {data.retryAfterSeconds
            ? `Reddit asked us to wait about ${Math.ceil(data.retryAfterSeconds / 60)} min.`
            : (data.reason ?? "Try again in a few minutes.")}
        </Notice>
      );
      break;
    case "api_error":
      body = (
        <Notice tone="danger" title="Reddit returned an error" action={retry}>
          <span className="font-mono text-[11px]">{data.reason ?? "Unknown error."}</span>
        </Notice>
      );
      break;
    case "ok":
      body = <Overview data={data} />;
      break;
  }

  return (
    <div>
      <PanelHeading
        title="Account"
        description="Your connected Reddit profile, where your karma comes from, and how your recent posts did."
        aside={
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            disabled={data.state === "loading"}
            className={`dash-btn-ghost !py-1.5 !text-xs ${FOCUS}`}
          >
            <ArrowClockwise size={13} aria-hidden="true" />
            Refresh from Reddit
          </button>
        }
      />
      <div aria-live="polite" aria-busy={data.state === "loading"}>
        {body}
      </div>
    </div>
  );
}

function Overview({ data }: { data: RedditOverviewOk }) {
  const { profile } = data;
  return (
    <div className="flex flex-col gap-4">
      {data.missingScopes.length > 0 ? (
        <Notice tone="info" title="Partial overview">
          Some sections are empty because these permissions were not granted:{" "}
          {data.missingScopes.join(", ")}. Reconnect Reddit and include them to fill them in.
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {profile.iconUrl ? (
          // Remote avatar from Reddit's CDN; next/image would need the host
          // allow-listed in config for a 40px icon.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.iconUrl} alt="" width={40} height={40} className="size-10 rounded-full bg-white/5" />
        ) : (
          <span className="grid size-10 place-items-center rounded-full bg-[#FF4500]/20 text-sm font-semibold text-[#FF4500]">
            {profile.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <a
            href={profile.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1 font-display text-base font-semibold text-white hover:underline ${FOCUS}`}
          >
            u/{profile.name}
            <ArrowSquareOut size={12} aria-hidden="true" />
            <span className="sr-only">(opens Reddit in a new tab)</span>
          </a>
          <p className="text-[11px] text-white/45">
            Account created {relativeTime(profile.createdAt)}
            {data.cached ? ` - cached, fetched ${relativeTime(data.fetchedAt)}` : ""}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <MiniStat label="Total karma" value={compactNumber(profile.totalKarma)} />
        <MiniStat label="Post karma" value={compactNumber(profile.linkKarma)} />
        <MiniStat label="Comment karma" value={compactNumber(profile.commentKarma)} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="dash-tile p-4" aria-label="Karma by subreddit">
          <h4 className="dash-label mb-3">Karma by subreddit</h4>
          {data.karmaBySubreddit.length === 0 ? (
            <p className="text-xs text-white/45">No per-community karma to show yet.</p>
          ) : (
            <BarChart
              bars={data.karmaBySubreddit.map((k) => ({
                label: `r/${k.subreddit}`,
                value: k.total,
                note: `${compactNumber(k.postKarma)} post, ${compactNumber(k.commentKarma)} comment`,
              }))}
              valueFormat={compactNumber}
            />
          )}
        </section>

        <section className="dash-tile p-4" aria-label="Recent posts">
          <h4 className="dash-label mb-3">Recent posts</h4>
          {data.recentPosts.length === 0 ? (
            <p className="text-xs text-white/45">No posts yet. Draft one in Compose &amp; Queue.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.recentPosts.map((post) => (
                <li key={post.id} className="rounded-lg border border-white/[0.06] p-2.5">
                  <a
                    href={absolutePermalink(post.permalink)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`text-xs font-medium text-white/90 hover:text-white hover:underline ${FOCUS}`}
                  >
                    {post.title}
                    <span className="sr-only"> (opens Reddit in a new tab)</span>
                  </a>
                  <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-white/45">
                    <span>r/{post.subreddit}</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <ArrowFatUp size={11} aria-hidden="true" />
                      {compactNumber(post.score)}
                      <span className="sr-only">points</span>
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <ChatCircle size={11} aria-hidden="true" />
                      {compactNumber(post.numComments)}
                      <span className="sr-only">comments</span>
                    </span>
                    <span>{relativeTime(post.createdAt)}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
