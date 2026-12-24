"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowClockwise, Warning, X } from "@phosphor-icons/react";

import type { Connection, PlatformId } from "@/types/connections";
import type { SetupReadiness } from "@/lib/connections/readiness";
import { PLATFORM_ORDER } from "@/lib/connections/platforms";
import {
  connectionsProvider,
  needsAttention,
  summarizeHealth,
} from "@/lib/connections/provider";
import { HealthSummary } from "./HealthSummary";
import { PlatformCard, type Availability } from "./PlatformCard";
import { ConnectPreflightModal } from "./ConnectPreflightModal";
import { RedditWorkspace } from "@/components/reddit/RedditWorkspace";

type PreflightTarget = {
  platform: PlatformId;
  mode: "connect" | "reconnect";
  connectionId?: string;
  initialScopes?: string[];
};

/** Maps the `?connect=` code set by the OAuth callback to user-facing copy. */
const RESULT_MESSAGES: Record<string, { tone: "ok" | "warn"; text: string }> = {
  ok: { tone: "ok", text: "Account connected." },
  denied: {
    tone: "warn",
    text: "You cancelled before granting access. Nothing changed.",
  },
  state_invalid: {
    tone: "warn",
    text: "That authorization link expired or was already used. Try connecting again.",
  },
  exchange_failed: {
    tone: "warn",
    text: "The platform refused to complete the connection. Try again.",
  },
  network_error: {
    tone: "warn",
    text: "Could not reach the platform - a network problem on our side, not a problem with your account. Try connecting again.",
  },
  identity_failed: {
    tone: "warn",
    text: "Connected, but we couldn't read your profile. Try again.",
  },
  partial_scopes: {
    tone: "warn",
    text: "Connected with limited access — some permissions were not granted.",
  },
  different_account: {
    tone: "warn",
    text: "You authorized a different account. The original still needs reconnecting.",
  },
  config_error: {
    tone: "warn",
    text: "That platform isn't configured yet.",
  },
  // Both of the below are fixed in the PROVIDER's dashboard. Retrying cannot
  // help, so the copy says what to change rather than "try again".
  scope_rejected: {
    tone: "warn",
    text: "The platform refused the permissions we asked for. The app usually needs a product or permission enabled in its developer console first - on LinkedIn, add the \u201CSign In with LinkedIn using OpenID Connect\u201D product. Retrying will not help until that changes.",
  },
  redirect_mismatch: {
    tone: "warn",
    text: "The platform rejected our callback URL. Add it to the app's authorized redirect URLs, exactly as shown on the platform card, with no trailing slash.",
  },
};

export function ConnectionsView() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [readiness, setReadiness] = useState<SetupReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ tone: "ok" | "warn"; text: string } | null>(
    null
  );
  const [preflight, setPreflight] = useState<PreflightTarget | null>(null);
  const [pendingDisconnect, setPendingDisconnect] = useState<Connection | null>(
    null
  );

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      // allSettled, NOT all: these are independent concerns. Readiness is
      // derived from env/config and needs no database, while list() hits the
      // connections table. With Promise.all a database outage rejected the
      // whole batch, readiness stayed null, and every card fell back to
      // "not_built" - telling the user six integrations do not exist when
      // they are built and only the connection list was unavailable.
      const [listed, ready] = await Promise.allSettled([
        connectionsProvider.list(),
        connectionsProvider.readiness(),
      ]);

      if (ready.status === "fulfilled") setReadiness(ready.value);
      if (listed.status === "fulfilled") setConnections(listed.value);

      // Only the connection list drives this banner. Readiness failing is
      // reported by the cards themselves.
      setError(
        listed.status === "rejected" ? "Could not load your connections." : null
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Mount-time fetch against our API (an external system), which is what
    // effects are for. `load(false)` performs no synchronous setState -
    // `loading` already starts true - but the lint rule cannot see through
    // the callback.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
  }, [load]);

  // Read the OAuth callback's result, then strip it from the URL so a refresh
  // does not replay the banner.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("connect");
    if (!code) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setResult(RESULT_MESSAGES[code] ?? { tone: "warn", text: "Something went wrong." });

    params.delete("connect");
    params.delete("platform");
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (query ? `?${query}` : "")
    );
  }, []);

  const health = useMemo(() => summarizeHealth(connections), [connections]);
  const attention = useMemo(
    () => connections.filter(needsAttention),
    [connections]
  );

  const byPlatform = useMemo(() => {
    const map = new Map<PlatformId, Connection[]>();
    for (const platform of PLATFORM_ORDER) map.set(platform, []);
    for (const c of connections) map.get(c.platform)?.push(c);
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
        return b.connectedAt.localeCompare(a.connectedAt);
      });
    }
    return map;
  }, [connections]);

  /**
   * Platforms you actually use, first.
   *
   * PLATFORM_ORDER is a fixed editorial order, which was fine when nothing was
   * connected. Once accounts exist it buries them among platforms that are
   * still asking for credentials, so the page reads as mostly unfinished when
   * in fact most of it is working.
   *
   * Connected platforms sort first; within each group the editorial order is
   * preserved, so cards do not jump around for any other reason.
   */
  const displayOrder = useMemo(() => {
    return [...PLATFORM_ORDER].sort((a, b) => {
      const aHas = (byPlatform.get(a)?.length ?? 0) > 0 ? 0 : 1;
      const bHas = (byPlatform.get(b)?.length ?? 0) > 0 ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return PLATFORM_ORDER.indexOf(a) - PLATFORM_ORDER.indexOf(b);
    });
  }, [byPlatform]);

  /**
   * Per-platform availability, derived from the setup endpoint.
   *
   * Every platform is always rendered - this page's job is to show the user
   * which social accounts they can connect, so hiding the ones that are not
   * ready would make the product look emptier than it is and give no clue
   * what is missing.
   */
  const availabilityOf = useMemo(() => {
    const map = new Map<PlatformId, { availability: Availability; missingEnv: string[] }>();
    for (const p of readiness?.platforms ?? []) {
      map.set(p.platform, {
        availability: !p.adapterReady
          ? "not_built"
          : p.connectable
            ? "ready"
            : "needs_credentials",
        missingEnv: p.missingEnv,
      });
    }
    return map;
  }, [readiness]);

  const confirmDisconnect = async () => {
    const target = pendingDisconnect;
    setPendingDisconnect(null);
    if (!target) return;

    setBusyId(target.id);
    try {
      await connectionsProvider.disconnect(target.id);
      await load(false);
    } catch {
      setError("Could not disconnect that account.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSetPrimary = async (connection: Connection) => {
    setBusyId(connection.id);
    try {
      await connectionsProvider.setPrimary(connection.id);
      await load(false);
    } catch {
      setError("Could not set that account as primary.");
    } finally {
      setBusyId(null);
    }
  };

  const hasConnections = connections.length > 0;

  return (
    <div className="pb-10">
      <header className="mb-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          <span className="text-gradient">Multi-Platform</span>{" "}
          <span className="text-white">Connect</span>
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/55">
          Connect YouTube, Facebook, Reddit, X, LinkedIn and Instagram
          accounts, see exactly what each one is allowed to do, and keep them
          authorized from a single place.
        </p>
      </header>

      {result && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-xl border p-3.5"
          style={{
            borderColor:
              result.tone === "ok"
                ? "color-mix(in srgb, var(--status-ok) 30%, transparent)"
                : "color-mix(in srgb, var(--status-warn) 30%, transparent)",
            background:
              result.tone === "ok"
                ? "color-mix(in srgb, var(--status-ok) 8%, transparent)"
                : "color-mix(in srgb, var(--status-warn) 8%, transparent)",
          }}
        >
          <p className="flex-1 text-sm text-white/80">{result.text}</p>
          <button
            type="button"
            onClick={() => setResult(null)}
            aria-label="Dismiss"
            className="rounded p-0.5 text-white/40 hover:text-white"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-[var(--status-danger)]/30 bg-[var(--status-danger)]/[0.08] p-3.5"
        >
          <Warning
            weight="fill"
            size={16}
            className="mt-px shrink-0 text-[var(--status-danger)]"
            aria-hidden="true"
          />
          <p className="flex-1 text-sm text-white/80">{error}</p>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss"
            className="rounded p-0.5 text-white/40 hover:text-white"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {loading ? (
        <SkeletonState />
      ) : (
        <>
          {hasConnections && (
            <HealthSummary
              health={health}
              remaining={PLATFORM_ORDER.filter(
                (p) => (byPlatform.get(p)?.length ?? 0) === 0
              )}
            />
          )}

          {attention.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--status-warn)]/25 bg-[var(--status-warn)]/[0.07] p-3.5">
              <Warning
                weight="fill"
                size={17}
                className="shrink-0 text-[var(--status-warn)]"
                aria-hidden="true"
              />
              <p className="flex-1 text-sm text-white/75">
                <strong className="font-semibold text-white">
                  {attention.length} account
                  {attention.length === 1 ? "" : "s"} need attention.
                </strong>{" "}
                Scheduled posts on{" "}
                {attention.map((c) => c.handle).join(", ")} may fail until these
                are reconnected.
              </p>
            </div>
          )}

          <>
              <div className="mt-4 flex items-center justify-between">
                <h2 className="dash-label">Platforms</h2>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="dash-btn-ghost !py-1.5 !text-xs"
                >
                  <ArrowClockwise size={13} aria-hidden="true" />
                  Refresh
                </button>
              </div>

              <div className="mt-3 grid items-start gap-3 xl:grid-cols-2">
                {displayOrder.map((platform) => (
                  <PlatformCard
                    key={platform}
                    platform={platform}
                    connections={byPlatform.get(platform) ?? []}
                    busyId={busyId}
                    availability={
                      availabilityOf.get(platform)?.availability ?? "not_built"
                    }
                    missingEnv={availabilityOf.get(platform)?.missingEnv ?? []}
                    onConnect={(p) =>
                      setPreflight({ platform: p, mode: "connect" })
                    }
                    onReconnect={(c) =>
                      setPreflight({
                        platform: c.platform,
                        mode: "reconnect",
                        connectionId: c.id,
                        initialScopes: c.grantedScopes,
                      })
                    }
                    onDisconnect={setPendingDisconnect}
                    onSetPrimary={handleSetPrimary}
                  />
                ))}
              </div>
          </>

          <RedditWorkspace
            connections={byPlatform.get("reddit") ?? []}
            readiness={readiness}
            onConnect={() => setPreflight({ platform: "reddit", mode: "connect" })}
            onReconnect={(c) =>
              setPreflight({
                platform: c.platform,
                mode: "reconnect",
                connectionId: c.id,
                initialScopes: c.grantedScopes,
              })
            }
          />
        </>
      )}

      {preflight && (
        <ConnectPreflightModal
          platform={preflight.platform}
          mode={preflight.mode}
          initialScopes={preflight.initialScopes}
          startUrl={
            preflight.mode === "reconnect" && preflight.connectionId
              ? connectionsProvider.startReconnect({
                  connectionId: preflight.connectionId,
                  platform: preflight.platform,
                })
              : connectionsProvider.startConnect({ platform: preflight.platform })
          }
          buildUrl={(scopes) =>
            preflight.mode === "reconnect" && preflight.connectionId
              ? connectionsProvider.startReconnect({
                  connectionId: preflight.connectionId,
                  platform: preflight.platform,
                  scopes,
                })
              : connectionsProvider.startConnect({
                  platform: preflight.platform,
                  scopes,
                })
          }
          onCancel={() => setPreflight(null)}
        />
      )}

      {pendingDisconnect && (
        <ConfirmDisconnect
          connection={pendingDisconnect}
          onCancel={() => setPendingDisconnect(null)}
          onConfirm={confirmDisconnect}
        />
      )}
    </div>
  );
}

function SkeletonState() {
  return (
    <div aria-busy="true" aria-label="Loading connections">
      <div className="dash-card mb-3 h-20 animate-pulse bg-white/[0.03]" />
      <div className="grid gap-3 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="dash-card h-64 animate-pulse bg-white/[0.03]" />
        ))}
      </div>
    </div>
  );
}

function ConfirmDisconnect({
  connection,
  onCancel,
  onConfirm,
}: {
  connection: Connection;
  onCancel: () => void;
  onConfirm: () => void;
}) {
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
        aria-labelledby="disconnect-title"
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#121212] p-5"
      >
        <h2
          id="disconnect-title"
          className="font-display text-base font-semibold text-white"
        >
          Disconnect {connection.handle}?
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-white/55">
          Unify will stop posting and collecting data for this account, and will
          ask the platform to revoke the token. You can reconnect at any time.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="dash-btn-ghost justify-center"
          >
            Keep connected
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="dash-btn-ghost dash-btn-danger justify-center !text-[#fca5a5]"
          >
            Disconnect
          </button>
        </div>
      </div>
    </div>
  );
}
