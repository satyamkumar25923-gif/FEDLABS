"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowClockwise,
  ChartLineUp,
  Eye,
  Key,
  Lightbulb,
  LockSimple,
  PencilSimpleLine,
  Plus,
  UserCircle,
  type Icon,
} from "@phosphor-icons/react";

import type { Connection, ConnectionStatus } from "@/types/connections";
import type { SetupReadiness } from "@/lib/connections/readiness";
import { DEFAULT_RATE_LIMITS, WATCH_FAILURE_LIMIT, type ComposeDraft } from "@/lib/client/reddit";
import { PlatformLogo } from "@/components/connections/PlatformLogo";
import { StatusPill } from "@/components/connections/StatusPill";
import { FOCUS } from "./shared";
import { DiscoverTab } from "./DiscoverTab";
import { IdeasTab } from "./IdeasTab";
import { WatchesTab } from "./WatchesTab";
import { ComposeTab } from "./ComposeTab";
import { AccountTab } from "./AccountTab";

type TabId = "discover" | "ideas" | "watches" | "compose" | "account";

const TABS: { id: TabId; label: string; icon: Icon; preview: { summary: string; points: string[] } }[] = [
  {
    id: "discover",
    label: "Discover",
    icon: ChartLineUp,
    preview: {
      summary: "Search a topic inside the communities you choose and read what people actually say.",
      points: [
        "Top posts with score, comments, age and a sentiment tag",
        "Recurring keywords and pain signals quoted from real posts",
        "Benchmark your own posts against the conversation",
        "Save any search as a watch, or draft a reply-worthy post from it",
      ],
    },
  },
  {
    id: "ideas",
    label: "Idea Finder",
    icon: Lightbulb,
    preview: {
      summary: "Turn complaints in a problem space into startup ideas, each tied to the posts behind it.",
      points: [
        "Problem, solution and audience for every idea",
        "Cited evidence links so you can check every claim",
        "Works without an AI key - shows the raw pain signals instead",
      ],
    },
  },
  {
    id: "watches",
    label: "Watches",
    icon: Eye,
    preview: {
      summary: "Re-run a saved search on a schedule and keep the answer fresh, without leaving a tab open.",
      points: [
        "Hourly, 6-hourly, daily or weekly",
        "Last run, status and errors at a glance",
        `Stops itself after ${WATCH_FAILURE_LIMIT} failures in a row to protect the account`,
      ],
    },
  },
  {
    id: "compose",
    label: "Compose & Queue",
    icon: PencilSimpleLine,
    preview: {
      summary: "Write a post, publish it now after a confirm step, or schedule it into a rate-limited queue.",
      points: [
        `At least ${DEFAULT_RATE_LIMITS.minMinutesBetweenPosts} min between posts, ${DEFAULT_RATE_LIMITS.minMinutesPerSubreddit} min per subreddit`,
        `No more than ${DEFAULT_RATE_LIMITS.maxPerDay} posts in 24 hours`,
        "Posts in an uncertain state are flagged, never silently retried",
      ],
    },
  },
  {
    id: "account",
    label: "Account",
    icon: UserCircle,
    preview: {
      summary: "Your Reddit profile, karma by community and how your recent posts performed.",
      points: ["Total, post and comment karma", "Karma by subreddit", "Recent posts with score and comments"],
    },
  },
];

const USABLE: ConnectionStatus[] = ["connected", "expiring_soon", "rate_limited", "scope_insufficient"];
const REAUTH: ConnectionStatus[] = ["expired", "revoked", "error"];

type Gate =
  | { kind: "connected"; connection: Connection }
  | { kind: "reauth"; connection: Connection }
  | { kind: "setup"; missingEnv: string[] }
  | { kind: "core"; missingEnv: string[] }
  | { kind: "connect" };

function gateOf(connections: Connection[], readiness: SetupReadiness | null): Gate {
  const usable = connections.find((c) => USABLE.includes(c.status));
  if (usable) return { kind: "connected", connection: usable };
  const broken = connections.find((c) => REAUTH.includes(c.status));
  if (broken) return { kind: "reauth", connection: broken };

  const platform = readiness?.platforms.find((p) => p.platform === "reddit");
  if (!platform || !platform.credentialsReady) {
    return {
      kind: "setup",
      missingEnv: platform?.missingEnv.length ? platform.missingEnv : ["REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET"],
    };
  }
  if (!platform.connectable) return { kind: "core", missingEnv: readiness?.core.missingEnv ?? [] };
  return { kind: "connect" };
}

/**
 * Everything from the Reddit prototype, rebuilt on the real integration:
 * topic search, idea finder, scheduled watches, compose + queue, account.
 *
 * Always rendered, even before Reddit is connected, so the user can see what
 * connecting unlocks. Until then the tabs show a preview and fetch nothing.
 */
export function RedditWorkspace({
  connections,
  readiness,
  onConnect,
  onReconnect,
}: {
  /** Reddit connections only, primary first. */
  connections: Connection[];
  readiness: SetupReadiness | null;
  onConnect: () => void;
  onReconnect: (connection: Connection) => void;
}) {
  const gate = gateOf(connections, readiness);
  const live = gate.kind === "connected";

  const [active, setActive] = useState<TabId>("discover");
  // Tabs mount on first visit and then stay mounted (hidden), so a search or
  // a half-written post survives switching tabs.
  const [visited, setVisited] = useState<Set<TabId>>(() => new Set(["discover"]));
  const [draft, setDraft] = useState<{ value: ComposeDraft | null; nonce: number }>({ value: null, nonce: 0 });
  const [watchSignal, setWatchSignal] = useState(0);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    discover: null,
    ideas: null,
    watches: null,
    compose: null,
    account: null,
  });

  const select = (id: TabId, focus = false) => {
    setActive(id);
    setVisited((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    if (focus) tabRefs.current[id]?.focus();
  };

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    select(TABS[next].id, true);
  };

  const reconnect = () => {
    if (gate.kind === "connected" || gate.kind === "reauth") onReconnect(gate.connection);
    else onConnect();
  };

  const handOff = (value: ComposeDraft) => {
    setDraft((d) => ({ value, nonce: d.nonce + 1 }));
    select("compose");
  };

  const panel = (id: TabId): ReactNode => {
    switch (id) {
      case "discover":
        return (
          <DiscoverTab
            onDraft={handOff}
            onReconnect={reconnect}
            onWatchCreated={() => setWatchSignal((n) => n + 1)}
          />
        );
      case "ideas":
        return <IdeasTab onDraft={handOff} onReconnect={reconnect} />;
      case "watches":
        return <WatchesTab refreshSignal={watchSignal} onReconnect={reconnect} />;
      case "compose":
        return (
          <ComposeTab
            key={draft.nonce}
            initialDraft={draft.value}
            canSubmit={gate.kind === "connected" && gate.connection.grantedScopes.includes("submit")}
            onReconnect={reconnect}
          />
        );
      case "account":
        return <AccountTab onReconnect={reconnect} />;
    }
  };

  return (
    <section className="mt-8" aria-labelledby="reddit-workspace-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04]">
            <PlatformLogo platform="reddit" size={16} />
          </span>
          <div>
            <h2 id="reddit-workspace-title" className="font-display text-lg font-semibold text-white">
              Reddit workspace
            </h2>
            <p className="text-xs text-white/45">
              Research, idea finding, scheduled reads and posting for your connected Reddit account.
            </p>
          </div>
        </div>
        {gate.kind === "connected" ? (
          <div className="flex items-center gap-2 text-xs text-white/60">
            <span className="truncate">{gate.connection.handle}</span>
            <StatusPill status={gate.connection.status} />
          </div>
        ) : null}
      </div>

      <GateBanner gate={gate} onConnect={onConnect} onReconnect={reconnect} />

      <div className="dash-card mt-3">
        <div
          role="tablist"
          aria-label="Reddit workspace"
          className="dash-scroll -mx-1 flex gap-1 overflow-x-auto px-1 pb-1"
        >
          {TABS.map((tab, i) => {
            const selected = active === tab.id;
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`reddit-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`reddit-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(tab.id)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${FOCUS} ${
                  selected
                    ? "border-[var(--dash-border-strong)] bg-white/[0.07] text-white"
                    : "border-transparent text-white/55 hover:bg-white/[0.035] hover:text-white"
                }`}
              >
                <TabIcon
                  size={14}
                  weight={selected ? "fill" : "regular"}
                  className={selected ? "text-[var(--unify-primary)]" : ""}
                  aria-hidden="true"
                />
                {tab.label}
                {!live ? <LockSimple size={11} className="text-white/30" aria-label="(preview)" /> : null}
              </button>
            );
          })}
        </div>

        <div className="mt-4 border-t border-[var(--dash-border)] pt-4">
          {TABS.map((tab) => (
            <div
              key={tab.id}
              role="tabpanel"
              id={`reddit-panel-${tab.id}`}
              aria-labelledby={`reddit-tab-${tab.id}`}
              hidden={active !== tab.id}
              tabIndex={0}
              className="outline-none focus-visible:ring-1 focus-visible:ring-white/20 rounded-lg"
            >
              {live ? (
                visited.has(tab.id) ? panel(tab.id) : null
              ) : (
                <Preview tab={tab} gate={gate} onConnect={onConnect} onReconnect={reconnect} />
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function GateBanner({
  gate,
  onConnect,
  onReconnect,
}: {
  gate: Gate;
  onConnect: () => void;
  onReconnect: () => void;
}) {
  if (gate.kind === "connected") {
    if (gate.connection.status !== "scope_insufficient") return null;
    return (
      <Banner tone="warn" title="Some Reddit permissions were not granted">
        <p>
          Features that need them will say so. Reconnect to grant them.
        </p>
        <button type="button" onClick={onReconnect} className={`dash-btn-ghost mt-2.5 !py-1.5 !text-xs ${FOCUS}`}>
          <ArrowClockwise size={13} aria-hidden="true" />
          Grant access
        </button>
      </Banner>
    );
  }

  if (gate.kind === "reauth") {
    return (
      <Banner tone="danger" title={`Reddit access for ${gate.connection.handle} needs renewing`}>
        <p>
          {gate.connection.status === "revoked"
            ? "Access was removed from Reddit's own settings."
            : "The token could not be refreshed."}{" "}
          Searches, watches and scheduled posts will fail until you reconnect.
        </p>
        <button type="button" onClick={onReconnect} className={`dash-btn-primary mt-2.5 !py-1.5 !text-xs ${FOCUS}`}>
          <ArrowClockwise size={13} aria-hidden="true" />
          Reconnect Reddit
        </button>
      </Banner>
    );
  }

  if (gate.kind === "connect") {
    return (
      <Banner tone="info" title="Connect Reddit to use the workspace">
        <p>
          You sign in on Reddit and approve exactly which permissions to grant. Nothing is read
          or posted until you do.
        </p>
        <button type="button" onClick={onConnect} className={`dash-btn-primary mt-2.5 !py-1.5 !text-xs ${FOCUS}`}>
          <Plus size={13} aria-hidden="true" />
          Connect Reddit
        </button>
      </Banner>
    );
  }

  if (gate.kind === "core") {
    return (
      <Banner tone="warn" title="Reddit is configured, but the app is not ready to store connections">
        <p>Set these shared variables in .env.local and restart the dev server:</p>
        <EnvList names={gate.missingEnv.length ? gate.missingEnv : ["DATABASE_URL"]} />
      </Banner>
    );
  }

  return (
    <Banner tone="warn" title="Reddit app credentials are missing" icon={Key}>
      <ol className="mt-1 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-white/65">
        <li>
          Open{" "}
          <a
            href="https://www.reddit.com/prefs/apps"
            target="_blank"
            rel="noopener noreferrer"
            className={`text-white underline ${FOCUS}`}
          >
            reddit.com/prefs/apps
          </a>{" "}
          and create an app of type <strong className="text-white">web app</strong>.
        </li>
        <li>
          Set its redirect URI to{" "}
          <code className="break-all rounded border border-white/[0.08] bg-black/40 px-1.5 py-0.5 font-mono text-[11px] text-white/80">
            http://localhost:3001/api/oauth/reddit/callback
          </code>{" "}
          (in production, your OAUTH_REDIRECT_BASE_URL followed by /api/oauth/reddit/callback).
        </li>
        <li>
          Put the app&rsquo;s id and secret in <code className="font-mono text-white/80">.env.local</code> as:
          <EnvList names={gate.missingEnv} />
        </li>
        <li>Restart the dev server, then come back and connect.</li>
      </ol>
    </Banner>
  );
}

function EnvList({ names }: { names: string[] }) {
  // Names only, never values - this is rendered to the browser.
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5">
      {names.map((name) => (
        <code
          key={name}
          className="rounded border border-white/[0.08] bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-white/70"
        >
          {name}
        </code>
      ))}
    </span>
  );
}

function Banner({
  tone,
  title,
  icon: BannerIcon,
  children,
}: {
  tone: "info" | "warn" | "danger";
  title: string;
  icon?: Icon;
  children: ReactNode;
}) {
  const color =
    tone === "danger" ? "var(--status-danger)" : tone === "warn" ? "var(--status-warn)" : "var(--status-info)";
  return (
    <div
      className="flex items-start gap-3 rounded-xl border p-4"
      style={{
        borderColor: `color-mix(in srgb, ${color} 28%, transparent)`,
        background: `color-mix(in srgb, ${color} 7%, transparent)`,
      }}
    >
      {BannerIcon ? (
        <BannerIcon size={17} weight="fill" className="mt-0.5 shrink-0" style={{ color }} aria-hidden="true" />
      ) : (
        <PlatformLogo platform="reddit" size={17} className="mt-0.5 shrink-0" />
      )}
      <div className="min-w-0 flex-1 text-sm leading-relaxed text-white/70">
        <p className="font-semibold text-white">{title}</p>
        {children}
      </div>
    </div>
  );
}

function Preview({
  tab,
  gate,
  onConnect,
  onReconnect,
}: {
  tab: (typeof TABS)[number];
  gate: Gate;
  onConnect: () => void;
  onReconnect: () => void;
}) {
  const TabIcon = tab.icon;
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <span className="dash-icon-chip" aria-hidden="true">
        <TabIcon size={18} weight="fill" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="dash-label">Preview - available once Reddit is connected</p>
        <h3 className="mt-1 font-display text-base font-semibold text-white">{tab.label}</h3>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--dash-body)]">{tab.preview.summary}</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {tab.preview.points.map((point) => (
            <li key={point} className="dash-tile px-3 py-2.5 text-xs leading-relaxed text-white/65">
              {point}
            </li>
          ))}
        </ul>
        {gate.kind === "connect" ? (
          <button type="button" onClick={onConnect} className={`dash-btn-primary mt-4 !py-1.5 !text-xs ${FOCUS}`}>
            <Plus size={13} aria-hidden="true" />
            Connect Reddit
          </button>
        ) : gate.kind === "reauth" ? (
          <button type="button" onClick={onReconnect} className={`dash-btn-primary mt-4 !py-1.5 !text-xs ${FOCUS}`}>
            <ArrowClockwise size={13} aria-hidden="true" />
            Reconnect Reddit
          </button>
        ) : (
          <p className="mt-4 text-[11px] text-white/40">Finish the setup steps above to unlock this.</p>
        )}
      </div>
    </div>
  );
}
