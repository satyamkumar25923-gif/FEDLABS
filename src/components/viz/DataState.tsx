"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  PlugsConnected,
  Database,
  WarningCircle,
  MagnifyingGlass,
  ArrowClockwise,
  Gauge,
  type Icon,
} from "@phosphor-icons/react";

/**
 * Every state a real data page can be in, other than having data.
 *
 * These exist because this dashboard reads live third-party APIs, and all of
 * these happen in practice: nothing connected yet, quota spent, access
 * revoked, database not provisioned. Rendering a plausible-looking chart in
 * any of them would be a lie that the user only discovers in a meeting.
 */
export type PageState =
  | "loading"
  | "ok"
  | "not_connected"
  | "not_configured"
  | "needs_reauth"
  | "api_error"
  | "no_channel"
  /** The request succeeded; the search term simply matched nothing. */
  | "no_results"
  /** An expensive call refused itself to protect the daily quota reserve. */
  | "quota_reserved"
  | "error";

const COPY: Record<
  Exclude<PageState, "ok" | "loading">,
  { icon: Icon; title: string; body: string; cta?: { label: string; href: string } }
> = {
  not_connected: {
    icon: PlugsConnected,
    title: "No YouTube channel connected",
    body: "This page reads live data from the YouTube Data API. Connect a channel and the charts fill with that channel's real numbers.",
    cta: { label: "Go to Connections", href: "/dashboard/connections" },
  },
  not_configured: {
    icon: Database,
    title: "Storage is not configured",
    body: "DATABASE_URL is not set, so there is nowhere to keep an authorized connection. Set it, run the migration, then connect a channel.",
    cta: { label: "View setup checklist", href: "/dashboard/connections" },
  },
  needs_reauth: {
    icon: ArrowClockwise,
    title: "Access needs renewing",
    body: "The stored refresh token no longer works - usually because access was revoked at Google. Reconnect the channel to restore it.",
    cta: { label: "Reconnect", href: "/dashboard/connections" },
  },
  api_error: {
    icon: Gauge,
    title: "YouTube could not be read",
    body: "The API returned an error. The exact reason is shown below.",
  },
  no_channel: {
    icon: WarningCircle,
    title: "That Google account has no channel",
    body: "The account authorized fine, but it has no YouTube channel, so there is nothing to report on. Create a channel and reconnect.",
    cta: { label: "Go to Connections", href: "/dashboard/connections" },
  },
  no_results: {
    icon: MagnifyingGlass,
    title: "Nothing matched that topic",
    body: "The search ran and came back empty. The term is probably a brand or acronym rather than a subject people publish about, too narrow, or misspelled.",
  },
  quota_reserved: {
    icon: Gauge,
    title: "Paused to protect today's quota",
    body: "Expensive searches are held back once the daily budget runs low, so cached pages keep working. The budget resets at midnight Pacific.",
  },
  error: {
    icon: WarningCircle,
    title: "Something went wrong",
    body: "The server could not build this page. The details are in the server logs.",
  },
};

export function DataState({
  state,
  reason,
}: {
  state: Exclude<PageState, "ok">;
  reason?: string | null;
}) {
  if (state === "loading") {
    return (
      <div className="dash-card mx-auto grid min-h-[220px] w-full max-w-2xl place-items-center !p-8">
        <div className="flex flex-col items-center gap-3">
          <motion.span
            className="size-6 rounded-full border-2 border-white/15 border-t-white/70"
            animate={{ rotate: 360 }}
            transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
          />
          <p className="text-sm text-[var(--dash-label)]">
            Reading live data from YouTube...
          </p>
        </div>
      </div>
    );
  }

  const copy = COPY[state];
  const StateIcon = copy.icon;

  return (
    <motion.div
      className="dash-card mx-auto flex w-full max-w-2xl flex-col items-start gap-4"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="dash-icon-chip" aria-hidden="true">
        <StateIcon size={18} weight="fill" />
      </span>

      <div className="max-w-xl">
        <h3 className="font-display text-base font-semibold text-white">
          {copy.title}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--dash-body)]">
          {copy.body}
        </p>
        {reason ? (
          <p className="mt-3 rounded-lg border border-[var(--dash-border)] bg-black/40 px-3 py-2 font-mono text-[11px] leading-relaxed text-white/60">
            {reason}
          </p>
        ) : null}
      </div>

      {copy.cta ? (
        <Link href={copy.cta.href} className="dash-btn-primary">
          {copy.cta.label}
        </Link>
      ) : null}
    </motion.div>
  );
}
