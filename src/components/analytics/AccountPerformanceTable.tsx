"use client";

import {
  InstagramLogo,
  LinkedinLogo,
  RedditLogo,
  XLogo,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import type { SocialAccountMetrics, SocialPlatform } from "@/types/analytics";

const PLATFORM_META: Record<
  SocialPlatform,
  { label: string; icon: typeof XLogo }
> = {
  x: { label: "X", icon: XLogo },
  linkedin: { label: "LinkedIn", icon: LinkedinLogo },
  reddit: { label: "Reddit", icon: RedditLogo },
  instagram: { label: "Instagram", icon: InstagramLogo },
};

type SortKey = "impressions" | "replies" | "engagementRate" | "conversionSignals";

interface AccountPerformanceTableProps {
  accounts: SocialAccountMetrics[];
  selectedAccountId: string | null;
  onSelectAccount: (accountId: string | null) => void;
}

export function AccountPerformanceTable({
  accounts,
  selectedAccountId,
  onSelectAccount,
}: AccountPerformanceTableProps) {
  const [sortBy, setSortBy] = useState<SortKey>("conversionSignals");

  const sorted = useMemo(() => {
    return [...accounts].sort((a, b) => b[sortBy] - a[sortBy]);
  }, [accounts, sortBy]);

  const maxConversions = Math.max(
    ...accounts.map((a) => a.conversionSignals),
    1
  );

  return (
    <section className="unify-panel-card rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Social Account Performance
          </h2>
          <p className="text-xs text-white/50">
            Compare reach, engagement, and conversion signals by connected account
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-white/45">Sort by:</span>
          <select
            aria-label="Sort accounts by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white focus:border-[#ff8a00] focus:outline-none"
          >
            <option value="conversionSignals" className="bg-[#0f1115]">
              Conversions
            </option>
            <option value="impressions" className="bg-[#0f1115]">
              Impressions
            </option>
            <option value="engagementRate" className="bg-[#0f1115]">
              Engagement Rate
            </option>
            <option value="replies" className="bg-[#0f1115]">
              Replies
            </option>
          </select>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[600px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-white/40">
              <th className="py-2.5 pr-4">Account</th>
              <th className="py-2.5 px-3 text-right">Impressions</th>
              <th className="py-2.5 px-3 text-right">Replies</th>
              <th className="py-2.5 px-3 text-right">Eng. Rate</th>
              <th className="py-2.5 px-3 text-right">Conversions</th>
              <th className="py-2.5 pl-3 text-right">Trend</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {sorted.map((acc) => {
              const meta = PLATFORM_META[acc.platform];
              const Icon = meta.icon;
              const isSelected = selectedAccountId === acc.accountId;
              const barPct = Math.round(
                (acc.conversionSignals / maxConversions) * 100
              );

              return (
                <tr
                  key={acc.accountId}
                  onClick={() =>
                    onSelectAccount(isSelected ? null : acc.accountId)
                  }
                  className={`cursor-pointer transition-colors hover:bg-white/[0.03] ${
                    isSelected ? "bg-white/[0.05]" : ""
                  }`}
                >
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/80">
                        <Icon weight="fill" size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">
                          {acc.handle}
                        </p>
                        <p className="truncate text-xs text-white/45">
                          {meta.label} · {acc.followers.toLocaleString("en-US")} followers
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-white/85">
                    {acc.impressions.toLocaleString("en-US")}
                  </td>
                  <td className="py-3 px-3 text-right text-white/75">
                    {acc.replies.toLocaleString("en-US")}
                  </td>
                  <td className="py-3 px-3 text-right text-white/85">
                    {acc.engagementRate.toFixed(1)}%
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="flex flex-col items-end gap-1">
                      <span className="font-semibold text-[#ffae43]">
                        {acc.conversionSignals}
                      </span>
                      <div className="h-1 w-20 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#ffae43] to-[#ff6200]"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td
                    className={`py-3 pl-3 text-right text-xs font-medium ${
                      acc.deltaPercent >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                  >
                    {acc.deltaPercent >= 0 ? "+" : ""}
                    {acc.deltaPercent}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
