"use client";

import Link from "next/link";
import {
  ArrowClockwise,
  Info,
  Key,
  Plus,
  Star,
  Trash,
} from "@phosphor-icons/react";
import type { Connection, PlatformId } from "@/types/connections";
import {
  CAPABILITY_LABELS,
  PLATFORMS,
  capabilitiesFor,
} from "@/lib/connections/platforms";
import { PlatformLogo } from "./PlatformLogo";
import { StatusPill } from "./StatusPill";
import { STATUS, relativeTime } from "./status";

function AccountRow({
  connection,
  busy,
  onReconnect,
  onDisconnect,
  onSetPrimary,
}: {
  connection: Connection;
  busy: boolean;
  onReconnect: (c: Connection) => void;
  onDisconnect: (c: Connection) => void;
  onSetPrimary: (c: Connection) => void;
}) {
  const presentation = STATUS[connection.status];
  const capabilities = capabilitiesFor(
    connection.platform,
    connection.grantedScopes
  );
  const initial = connection.displayName.charAt(0).toUpperCase();

  return (
    <li className="dash-tile p-3.5">
      <div className="flex flex-wrap items-start gap-3">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.07] text-sm font-semibold text-white/70"
        >
          {initial}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-sm font-semibold text-white">
              {connection.handle}
            </span>
            {connection.isPrimary && (
              <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.05] px-1.5 py-px text-[10px] uppercase tracking-wide text-white/45">
                <Star weight="fill" size={9} aria-hidden="true" />
                Primary
              </span>
            )}
            <StatusPill status={connection.status} />
          </div>

          <p className="mt-0.5 text-xs text-white/45">
            {connection.ownedBy} · synced {relativeTime(connection.lastSyncedAt)}
            {connection.status !== "revoked" &&
              (connection.canAutoRenew ? (
                /* An access token lasting an hour is normal. What matters to
                   the user is whether they will have to do anything about it,
                   and with a refresh token stored the answer is no. Showing a
                   countdown here just manufactures anxiety. */
                <>
                  {" "}
                  ·{" "}
                  <span title="A refresh token is stored, so access is renewed automatically before it expires.">
                    renews automatically
                  </span>
                </>
              ) : (
                connection.tokenExpiresAt && (
                  <>
                    {" "}
                    · access expires {relativeTime(connection.tokenExpiresAt)}
                    {" "}(reconnect needed)
                  </>
                )
              ))}
          </p>

          {/* Capabilities derived from granted scopes - the honest answer to
              "what can this account actually do right now". */}
          {capabilities.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1">
              {capabilities.map((cap) => (
                <li
                  key={cap}
                  className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[11px] text-white/55"
                >
                  {CAPABILITY_LABELS[cap]}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[11px] text-white/35">
              No active permissions.
            </p>
          )}

          {connection.statusDetail && (
            <p className="mt-2 flex items-start gap-1.5 text-xs leading-snug text-white/55">
              <Info
                weight="fill"
                size={13}
                className="mt-px shrink-0"
                style={{ color: presentation.color }}
                aria-hidden="true"
              />
              {connection.statusDetail}
            </p>
          )}

          {connection.status === "rate_limited" &&
            connection.rateLimitResetAt && (
              <p className="mt-1 text-xs text-white/45">
                Quota resets {relativeTime(connection.rateLimitResetAt)}.
              </p>
            )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {presentation.action && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onReconnect(connection)}
              className="dash-btn-primary !px-3 !py-1.5 !text-xs"
            >
              <ArrowClockwise size={13} aria-hidden="true" />
              {presentation.action}
            </button>
          )}
          {!connection.isPrimary && connection.status === "connected" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onSetPrimary(connection)}
              className="dash-btn-ghost !px-2.5 !py-1.5 !text-xs"
            >
              Make primary
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => onDisconnect(connection)}
            aria-label={`Disconnect ${connection.handle}`}
            className="dash-btn-ghost dash-btn-danger !px-2.5 !py-1.5 !text-xs"
          >
            <Trash size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </li>
  );
}

/**
 * Whether this platform can actually be connected right now.
 *
 * Kept on the card rather than in a separate setup panel: the answer to "why
 * can I not connect this?" belongs next to the button that is refusing, not in
 * a checklist somewhere else on the page.
 */
export type Availability = "ready" | "needs_credentials" | "not_built";

export function PlatformCard({
  platform,
  connections,
  busyId,
  availability,
  missingEnv,
  onConnect,
  onReconnect,
  onDisconnect,
  onSetPrimary,
}: {
  platform: PlatformId;
  connections: Connection[];
  busyId: string | null;
  availability: Availability;
  missingEnv: string[];
  onConnect: (p: PlatformId) => void;
  onReconnect: (c: Connection) => void;
  onDisconnect: (c: Connection) => void;
  onSetPrimary: (c: Connection) => void;
}) {
  const definition = PLATFORMS[platform];

  return (
    <section
      className="dash-card relative h-full overflow-hidden"
      aria-labelledby={`platform-${platform}`}
    >
      <span
        aria-hidden="true"
        className="dash-platform-edge"
        style={{
          ["--platform-color" as string]: definition.brandColor,
        }}
      />

      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.04]">
            <PlatformLogo platform={platform} size={20} />
          </span>
          <div className="min-w-0">
            <h2
              id={`platform-${platform}`}
              className="font-display text-base font-semibold text-white"
            >
              {definition.name}
              {connections.length > 0 && (
                <span className="ml-2 text-sm font-normal text-white/40">
                  {connections.length} account
                  {connections.length === 1 ? "" : "s"}
                </span>
              )}
            </h2>
            <p className="mt-0.5 text-xs leading-snug text-white/45">
              {definition.blurb}
            </p>
          </div>
        </div>

        {availability === "not_built" ? (
          <span className="shrink-0 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-white/35">
            Coming soon
          </span>
        ) : (
          availability === "needs_credentials" ? (
          <Link
            href="/dashboard/settings"
            className="dash-btn-ghost shrink-0 !py-1.5 !text-xs"
            title={`Add ${definition.name} client id and secret in Settings`}
          >
            <Key size={13} weight="fill" aria-hidden="true" />
            Set up
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => onConnect(platform)}
            disabled={availability !== "ready"}
            className="dash-btn-ghost shrink-0 !py-1.5 !text-xs disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={13} aria-hidden="true" />
            {connections.length > 0 ? "Add account" : "Connect"}
          </button>
          )
        )}
      </div>

      {connections.length > 0 ? (
        <ul className="mt-4 flex flex-col gap-2">
          {connections.map((connection) => (
            <AccountRow
              key={connection.id}
              connection={connection}
              busy={busyId === connection.id}
              onReconnect={onReconnect}
              onDisconnect={onDisconnect}
              onSetPrimary={onSetPrimary}
            />
          ))}
        </ul>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-white/[0.09] p-5 text-center">
          {availability === "ready" ? (
            <>
              <p className="text-sm text-white/55">
                No {definition.name} account connected yet.
              </p>
              <button
                type="button"
                onClick={() => onConnect(platform)}
                className="dash-btn-primary mx-auto mt-3 !py-1.5 !text-xs"
              >
                <Plus size={13} aria-hidden="true" />
                Connect {definition.name}
              </button>
            </>
          ) : availability === "needs_credentials" ? (
            <>
              <p className="text-sm text-white/55">
                {definition.name} needs app credentials before it can be
                connected.
              </p>
              {/* Names only, never values - this is rendered to the browser. */}
              <p className="mt-2 flex flex-wrap justify-center gap-1.5">
                {missingEnv.map((name) => (
                  <code
                    key={name}
                    className="rounded border border-white/[0.08] bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-white/50"
                  >
                    {name}
                  </code>
                ))}
              </p>
              {/* Naming the missing variables without saying where they go
                  left this card a dead end - the obvious next question is
                  "where do I put them?", so answer it here. */}
              <Link
                href="/dashboard/settings"
                className="dash-btn-primary mx-auto mt-3 inline-flex !py-1.5 !text-xs"
              >
                <Key size={13} weight="fill" aria-hidden="true" />
                Add {definition.name} credentials
              </Link>
            </>
          ) : (
            <p className="text-sm text-white/45">
              The {definition.name} integration is not built yet.
            </p>
          )}
        </div>
      )}

      {/* Honest integration caveat - surfaces the real-world constraint now
          rather than discovering it during Step 2. */}
      {definition.integration.caveat && (
        <details className="group mt-3">
          <summary className="cursor-pointer list-none text-[11px] text-white/35 transition-colors hover:text-white/60">
            Integration notes
            <span className="ml-1 inline-block transition-transform group-open:rotate-90">
              ›
            </span>
          </summary>
          <div className="mt-2 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3 text-[11px] leading-relaxed text-white/50">
            <p>{definition.integration.caveat}</p>
            <p className="mt-1.5 text-white/35">
              Token lifetime: {definition.integration.tokenLifetime} · Refresh
              tokens: {definition.integration.refreshTokens.replace("_", " ")} ·
              Trend API: {definition.integration.trendAccess}
            </p>
          </div>
        </details>
      )}
    </section>
  );
}
