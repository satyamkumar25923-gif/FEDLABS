"use client";

import {
  ArrowLeft,
  ChartBar,
  ChatCircleDots,
  DownloadSimple,
  Funnel,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { UnifyLogo } from "@/components/brand/UnifyLogo";
import { getAnalyticsDataset } from "@/lib/analytics-mock";
import type {
  AnalyticsTab,
  MetricKey,
  SocialPlatform,
  TimeRange,
} from "@/types/analytics";
import { AccountPerformanceTable } from "./AccountPerformanceTable";
import { AgentPerformanceTable } from "./AgentPerformanceTable";
import { InsightsPanel } from "./InsightsPanel";
import { KpiSummaryGrid } from "./KpiSummaryGrid";
import { PerformanceTrendChart } from "./PerformanceTrendChart";

const TIME_RANGES: { id: TimeRange; label: string }[] = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
];

const PLATFORMS: { id: "all" | SocialPlatform; label: string }[] = [
  { id: "all", label: "All platforms" },
  { id: "x", label: "X" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "reddit", label: "Reddit" },
  { id: "instagram", label: "Instagram" },
];

const TABS: { id: AnalyticsTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "accounts", label: "Accounts" },
  { id: "agents", label: "AI Agents" },
  { id: "insights", label: "Insights" },
];

export function AnalyticsDashboard() {
  const [timeRange, setTimeRange] = useState<TimeRange>("30d");
  const [platform, setPlatform] = useState<"all" | SocialPlatform>("all");
  const [activeTab, setActiveTab] = useState<AnalyticsTab>("overview");
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>("impressions");
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(
    null
  );

  const dataset = useMemo(() => getAnalyticsDataset(timeRange), [timeRange]);

  const filteredAccounts = useMemo(() => {
    if (platform === "all") return dataset.accounts;
    return dataset.accounts.filter((a) => a.platform === platform);
  }, [dataset.accounts, platform]);

  const selectedAccount = useMemo(
    () =>
      dataset.accounts.find((a) => a.accountId === selectedAccountId) ?? null,
    [dataset.accounts, selectedAccountId]
  );

  const filteredAgents = useMemo(() => {
    if (!selectedAccount) return dataset.agents;
    return dataset.agents.filter((agent) =>
      agent.assignedAccounts.includes(selectedAccount.handle)
    );
  }, [dataset.agents, selectedAccount]);

  const handleExportCsv = () => {
    const header = [
      "Account",
      "Platform",
      "Impressions",
      "Replies",
      "EngagementRate",
      "ConversionSignals",
    ];
    const rows = filteredAccounts.map((a) => [
      a.handle,
      a.platform,
      String(a.impressions),
      String(a.replies),
      `${a.engagementRate}%`,
      String(a.conversionSignals),
    ]);
    const csv = [header, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `unify-analytics-${timeRange}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="unify-app-shell min-h-screen text-white">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0f1115]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <ArrowLeft size={14} />
              Home
            </Link>
            <UnifyLogo size={26} showWordmark />
            <span className="hidden rounded-full border border-[#ff8a00]/30 bg-[#ff8a00]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#ffae43] sm:inline-flex items-center gap-1">
              <ChartBar weight="fill" size={12} />
              Analytics
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <ChatCircleDots weight="fill" size={15} className="text-[#ffae43]" />
              Unify Chat
            </Link>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#ffae43] to-[#ff6200] px-3 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90"
            >
              <DownloadSimple weight="bold" size={14} />
              Export CSV
            </button>
          </div>
        </div>
      </header>

      <div className="relative">
        <div className="unify-main-bg" aria-hidden="true" />
        <main className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="space-y-6">
          {/* Title & Global Filters */}
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow text-[#ffae43]">Marketing Intelligence</p>
              <h1 className="font-display mt-1 text-2xl font-semibold text-white sm:text-3xl">
                Account & AI Agent Analytics
              </h1>
              <p className="mt-1 text-sm text-white/55">
                Track impressions, replies, engagement, and conversion signals
                across your connected channels and autonomous agents.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] p-1">
                {TIME_RANGES.map((range) => (
                  <button
                    key={range.id}
                    type="button"
                    onClick={() => setTimeRange(range.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      timeRange === range.id
                        ? "bg-white/15 text-white"
                        : "text-white/55 hover:text-white"
                    }`}
                  >
                    {range.label}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white/75">
                <Funnel weight="fill" size={13} className="text-white/45" />
                <span className="sr-only">Filter by platform</span>
                <select
                  value={platform}
                  onChange={(e) => {
                    setPlatform(e.target.value as "all" | SocialPlatform);
                    setSelectedAccountId(null);
                  }}
                  className="bg-transparent text-xs text-white focus:outline-none"
                >
                  {PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#0f1115]">
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* View Tabs + Active Account Filter Chip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
            <nav className="flex flex-wrap items-center gap-1.5">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeTab === tab.id
                      ? "unify-nav-active text-white"
                      : "text-white/55 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            {selectedAccount && (
              <button
                type="button"
                onClick={() => setSelectedAccountId(null)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#ff8a00]/40 bg-[#ff8a00]/10 px-3 py-1 text-xs font-medium text-[#ffae43] hover:bg-[#ff8a00]/20"
              >
                Filtered by {selectedAccount.handle}
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>

          {/* Tab Content */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              <KpiSummaryGrid
                kpis={dataset.kpis}
                selectedMetric={selectedMetric}
                onSelectMetric={setSelectedMetric}
              />
              <PerformanceTrendChart
                data={dataset.timeSeries}
                selectedMetric={selectedMetric}
                onSelectMetric={setSelectedMetric}
              />
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <AccountPerformanceTable
                  accounts={filteredAccounts}
                  selectedAccountId={selectedAccountId}
                  onSelectAccount={setSelectedAccountId}
                />
                <AgentPerformanceTable agents={filteredAgents} />
              </div>
              <InsightsPanel insights={dataset.insights} />
            </div>
          )}

          {activeTab === "accounts" && (
            <div className="space-y-6">
              <KpiSummaryGrid
                kpis={dataset.kpis}
                selectedMetric={selectedMetric}
                onSelectMetric={setSelectedMetric}
              />
              <AccountPerformanceTable
                accounts={filteredAccounts}
                selectedAccountId={selectedAccountId}
                onSelectAccount={setSelectedAccountId}
              />
            </div>
          )}

          {activeTab === "agents" && (
            <div className="space-y-6">
              <KpiSummaryGrid
                kpis={dataset.kpis}
                selectedMetric={selectedMetric}
                onSelectMetric={setSelectedMetric}
              />
              <AgentPerformanceTable agents={filteredAgents} />
            </div>
          )}

          {activeTab === "insights" && (
            <div className="space-y-6">
              <InsightsPanel insights={dataset.insights} />
              <PerformanceTrendChart
                data={dataset.timeSeries}
                selectedMetric={selectedMetric}
                onSelectMetric={setSelectedMetric}
              />
            </div>
          )}
          </div>
        </main>
      </div>
    </div>
  );
}
