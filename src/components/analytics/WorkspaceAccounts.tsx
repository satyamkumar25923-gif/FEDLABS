"use client";

import Link from "next/link";
import {
  ArrowSquareOut,
  CheckCircle,
  Info,
  Lock,
  WarningCircle,
} from "@phosphor-icons/react";

import { PlatformLogo } from "@/components/connections/PlatformLogo";
import { PLATFORMS } from "@/lib/connections/platforms";
import type { PlatformId } from "@/types/connections";

/**
 * Every connected account, measured where the platform allows it and
 * explained where it does not.
 *
 * The design problem this solves: connecting six platforms does not give six
 * sets of charts. YouTube hands over a full analytics API; LinkedIn hands
 * over a name. A grid of cards that all LOOK like data cards would imply
 * parity that does not exist, so a card without numbers is visibly a
 * different kind of card - it carries an explanation instead, in the
 * platform's own terms.
 *
 * What this deliberately does NOT do: invent a number, show a zero where the
 * answer is "unknown", or total figures across platforms that count
 * differently.
 */

export type AccountMetric = {
  key: string;
  label: string;
  value: number | null;
  kind: "count" | "percent";
  note: string | null;
};

export type Account = {
  connectionId: string;
  platform: PlatformId;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isPrimary: boolean;
  state: "ok" | "no_analytics" | "needs_reauth" | "error";
  reason: string | null;
  remedy: string | null;
  metrics: AccountMetric[];
  recent: {
    id: string;
    title: string;
    publishedAt: string;
    url: string | null;
    primaryMetric: number;
    primaryMetricLabel: string;
  }[];
};

const compact = (n: number): string =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** Icon and tone per state. A missing number is not an error. */
const STATE_STYLE: Record<
  Account["state"],
  { icon: typeof Info; label: string; className: string }
> = {
  ok: { icon: CheckCircle, label: "Reporting", className: "text-[var(--viz-3)]" },
  no_analytics: { icon: Lock, label: "No analytics available", className: "text-white/40" },
  needs_reauth: { icon: WarningCircle, label: "Needs reconnecting", className: "text-[var(--viz-2)]" },
  error: { icon: WarningCircle, label: "Could not read", className: "text-[var(--viz-2)]" },
};

export function WorkspaceAccounts({
  accounts,
  totals,
}: {
  accounts: Account[];
  totals: {
    connectedAccounts: number;
    reportingAccounts: number;
    audience: number;
    audienceFrom: number;
  } | null;
}) {
  if (accounts.length === 0) {
    return (
      <div className="dash-card text-center">
        <p className="text-sm text-white/60">
          No accounts connected yet.{" "}
          <Link href="/dashboard/connections" className="text-white underline underline-offset-2">
            Connect one
          </Link>{" "}
          to see it reported here.
        </p>
      </div>
    );
  }

  // Reporting accounts first: the cards with real numbers are what someone
  // came here to read, and burying them under explanations is backwards.
  const ordered = [...accounts].sort((a, b) => {
    if (a.state === b.state) return a.platform.localeCompare(b.platform);
    return a.state === "ok" ? -1 : b.state === "ok" ? 1 : 0;
  });

  return (
    <section className="dash-stack">
      {totals && (
        <div className="dash-card">
          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
            <Figure label="Connected accounts" value={String(totals.connectedAccounts)} />
            <Figure
              label="Reporting data"
              value={`${totals.reportingAccounts} of ${totals.connectedAccounts}`}
            />
            <Figure label="Total audience" value={compact(totals.audience)} />
          </div>
          {/* Say where the total came from. Otherwise a figure drawn from one
              platform reads as a whole-workspace number. */}
          <p className="mt-3 text-[11px] leading-relaxed text-white/45">
            Audience is summed across the {totals.audienceFrom}{" "}
            {totals.audienceFrom === 1 ? "account that reports" : "accounts that report"} it.
            Views and engagement are deliberately not totalled - each platform counts them
            differently, so a combined figure would not mean anything.
          </p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {ordered.map((account) => (
          <AccountCard key={account.connectionId} account={account} />
        ))}
      </div>
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wider text-white/45">{label}</p>
      <p className="mt-0.5 text-2xl font-medium tabular-nums text-white">{value}</p>
    </div>
  );
}

function AccountCard({ account }: { account: Account }) {
  const platform = PLATFORMS[account.platform];
  const style = STATE_STYLE[account.state];
  const StateIcon = style.icon;

  return (
    <article className="dash-card flex flex-col gap-4">
      <header className="flex items-start gap-3">
        <PlatformLogo platform={account.platform} size={20} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-medium text-white">{account.displayName}</h3>
            {account.isPrimary && (
              <span className="shrink-0 rounded-full border border-white/15 px-1.5 py-0.5 text-[10px] text-white/50">
                Primary
              </span>
            )}
          </div>
          <p className="truncate text-xs text-white/45">
            {platform.name}
            {account.handle !== account.displayName ? ` · ${account.handle}` : ""}
          </p>
        </div>
        <span
          className={`flex shrink-0 items-center gap-1 text-[11px] ${style.className}`}
          title={style.label}
        >
          <StateIcon size={13} weight="fill" aria-hidden="true" />
          <span className="sr-only">{style.label}</span>
        </span>
      </header>

      {account.state === "ok" ? (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {account.metrics.map((metric) => (
              <div key={metric.key}>
                <dt className="text-[11px] uppercase tracking-wider text-white/45">
                  {metric.label}
                </dt>
                <dd className="mt-0.5 text-lg font-medium tabular-nums text-white">
                  {metric.value === null ? (
                    // An unknown is not a zero. Saying "0" where we mean "we
                    // have nothing to measure" is a false claim about the
                    // account's performance.
                    <span className="text-sm font-normal text-white/35">Not available</span>
                  ) : metric.kind === "percent" ? (
                    `${metric.value}%`
                  ) : (
                    compact(metric.value)
                  )}
                </dd>
                {metric.note && (
                  <p className="mt-0.5 text-[10px] text-white/35">{metric.note}</p>
                )}
              </div>
            ))}
          </dl>

          {account.recent.length > 0 && (
            <div className="border-t border-white/8 pt-3">
              <p className="mb-2 text-[11px] uppercase tracking-wider text-white/45">
                Most recent
              </p>
              <ul className="space-y-1.5">
                {account.recent.map((item) => (
                  <li key={item.id} className="flex items-baseline gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-white/75">
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-white hover:underline"
                        >
                          {item.title}
                          <ArrowSquareOut size={10} className="ml-1 inline" aria-hidden="true" />
                        </a>
                      ) : (
                        item.title
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums text-white/45">
                      {compact(item.primaryMetric)} {item.primaryMetricLabel}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        /* No numbers. Explain, in the platform's terms, and point at the fix
           when one exists - rather than render an empty chart that reads as
           a bug in our dashboard. */
        <div className="flex flex-1 flex-col gap-2 rounded-lg border border-white/8 bg-white/[0.02] p-3">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-white/50">
            <StateIcon size={12} weight="fill" aria-hidden="true" />
            {style.label}
          </p>
          <p className="text-xs leading-relaxed text-white/55">{account.reason}</p>
          {account.remedy && (
            <p className="text-xs leading-relaxed text-white/40">{account.remedy}</p>
          )}
          {account.state === "needs_reauth" && (
            <Link
              href="/dashboard/connections"
              className="dash-btn-ghost mt-1 self-start !py-1 !text-xs"
            >
              Reconnect
            </Link>
          )}
        </div>
      )}
    </article>
  );
}
