"use client";

import Link from "next/link";
import { CheckCircle, CurrencyDollar, Prohibit } from "@phosphor-icons/react";

import { PlatformLogo } from "@/components/connections/PlatformLogo";
import { PLATFORMS, PLATFORM_ORDER } from "@/lib/connections/platforms";
import { CAPABILITIES } from "@/lib/platforms/capabilities";
import type { PlatformId } from "@/types/connections";

/**
 * Which platforms can answer "what is trending?", and which cannot.
 *
 * This exists because the honest answer is uncomfortable and easy to hide:
 * of the six platforms, only two expose trend data we can actually read for
 * free. Facebook, Instagram and LinkedIn have NO trends API at any price, and
 * X puts it behind a paid tier.
 *
 * Saying that plainly is better than letting someone connect six accounts and
 * slowly work out that the trends board only ever reflects YouTube. It also
 * reframes the page correctly: trend discovery comes from where data exists,
 * and the resulting advice is then applied to every platform - which is what
 * the per-platform recommendations below the board do.
 */

const ICON = {
  available: { icon: CheckCircle, className: "text-[var(--viz-3)]", label: "Free API" },
  paid_tier: { icon: CurrencyDollar, className: "text-[var(--viz-2)]", label: "Paid tier" },
  no_api: { icon: Prohibit, className: "text-white/30", label: "No API" },
} as const;

type Shown = keyof typeof ICON;

function shownState(platform: PlatformId): Shown {
  const trends = CAPABILITIES[platform].trends;
  if (trends === "available") return "available";
  if (trends === "paid_tier") return "paid_tier";
  return "no_api";
}

export function PlatformCoverage({
  connected,
}: {
  /** Platforms the user has actually connected, for the "connected" marker. */
  connected: PlatformId[];
}) {
  const connectedSet = new Set(connected);

  const sources = PLATFORM_ORDER.filter((p) => shownState(p) === "available");

  return (
    <section className="dash-card">
      <div className="dash-card-header">
        <h2 className="text-sm font-medium text-white">Where trend data comes from</h2>
        <p className="mt-1 text-xs leading-relaxed text-white/50">
          Only {sources.length} of the {PLATFORM_ORDER.length} platforms expose trend data we
          can read for free. Discovery runs on those; the advice below the board is then
          applied to every platform you have connected.
        </p>
      </div>

      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {PLATFORM_ORDER.map((platform) => {
          const state = shownState(platform);
          const { icon: Icon, className, label } = ICON[state];
          const isConnected = connectedSet.has(platform);

          return (
            <li
              key={platform}
              className="flex items-start gap-2.5 rounded-lg border border-white/8 bg-white/[0.02] p-2.5"
            >
              <PlatformLogo platform={platform} size={16} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-medium text-white">
                  {PLATFORMS[platform].name}
                  {isConnected && (
                    <span className="rounded-full bg-[var(--viz-3)]/15 px-1.5 py-px text-[9px] uppercase tracking-wide text-[var(--viz-3)]">
                      Connected
                    </span>
                  )}
                </p>
                <p className={`mt-0.5 flex items-center gap-1 text-[11px] ${className}`}>
                  <Icon size={11} weight="fill" aria-hidden="true" />
                  {label}
                </p>
              </div>
            </li>
          );
        })}
      </ul>

      {connected.length < PLATFORM_ORDER.length && (
        <p className="mt-3 text-[11px] text-white/40">
          <Link
            href="/dashboard/connections"
            className="text-white/70 underline underline-offset-2 hover:text-white"
          >
            Connect more accounts
          </Link>{" "}
          to have the recommendations cover them.
        </p>
      )}
    </section>
  );
}
