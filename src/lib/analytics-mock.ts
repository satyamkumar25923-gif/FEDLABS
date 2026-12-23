import type {
  AiAgentMetrics,
  AnalyticsDataset,
  AnalyticsInsight,
  SocialAccountMetrics,
  TimeRange,
  TimeSeriesPoint,
} from "@/types/analytics";

const BASE_ACCOUNTS: SocialAccountMetrics[] = [
  {
    accountId: "acc-x-founder",
    handle: "@acme_founder",
    displayName: "Founder X",
    platform: "x",
    followers: 24800,
    impressions: 142600,
    replies: 1840,
    engagementRate: 4.8,
    conversionSignals: 96,
    deltaPercent: 18.4,
    topPostPreview:
      "Why we replaced 4 marketing tools with a single autonomous agent loop...",
  },
  {
    accountId: "acc-li-company",
    handle: "Acme Labs",
    displayName: "Acme Labs LinkedIn",
    platform: "linkedin",
    followers: 16200,
    impressions: 98400,
    replies: 920,
    engagementRate: 6.2,
    conversionSignals: 134,
    deltaPercent: 24.1,
    topPostPreview:
      "How our 3-person team scaled outbound & community replies by 5x.",
  },
  {
    accountId: "acc-rd-saas",
    handle: "u/acmelabs_hq",
    displayName: "Reddit Community",
    platform: "reddit",
    followers: 5400,
    impressions: 64200,
    replies: 1120,
    engagementRate: 7.4,
    conversionSignals: 88,
    deltaPercent: 14.7,
    topPostPreview:
      "Breakdown: Real conversion metrics from 30 days of founder-led replies.",
  },
  {
    accountId: "acc-ig-brand",
    handle: "@acmelabs.ai",
    displayName: "Acme Instagram",
    platform: "instagram",
    followers: 11900,
    impressions: 51800,
    replies: 410,
    engagementRate: 3.1,
    conversionSignals: 29,
    deltaPercent: -4.2,
    topPostPreview:
      "60-second walkthrough of our campaign attribution workflow.",
  },
];

const BASE_AGENTS: AiAgentMetrics[] = [
  {
    agentId: "agent-lead-qualifier",
    name: "Lead Qualifier",
    role: "High-intent reply & DM triage",
    status: "active",
    assignedAccounts: ["@acme_founder", "Acme Labs"],
    actionsCount: 1420,
    repliesGenerated: 860,
    engagementGenerated: 4120,
    conversionSignals: 158,
    efficiencyScore: 92,
    deltaPercent: 21.6,
  },
  {
    agentId: "agent-content-strategist",
    name: "Content Strategist",
    role: "Thread drafting & hook testing",
    status: "active",
    assignedAccounts: ["@acme_founder", "Acme Labs", "@acmelabs.ai"],
    actionsCount: 980,
    repliesGenerated: 310,
    engagementGenerated: 6840,
    conversionSignals: 112,
    efficiencyScore: 87,
    deltaPercent: 15.3,
  },
  {
    agentId: "agent-community-scout",
    name: "Community Scout",
    role: "Subreddit & niche thread engagement",
    status: "active",
    assignedAccounts: ["u/acmelabs_hq", "@acme_founder"],
    actionsCount: 1640,
    repliesGenerated: 1190,
    engagementGenerated: 3540,
    conversionSignals: 77,
    efficiencyScore: 79,
    deltaPercent: 9.8,
  },
  {
    agentId: "agent-repurpose-bot",
    name: "Clip Repurposer",
    role: "Short-form & carousel adaptation",
    status: "paused",
    assignedAccounts: ["@acmelabs.ai"],
    actionsCount: 410,
    repliesGenerated: 140,
    engagementGenerated: 1290,
    conversionSignals: 19,
    efficiencyScore: 61,
    deltaPercent: -3.5,
  },
];

const INSIGHTS: AnalyticsInsight[] = [
  {
    id: "ins-1",
    category: "account",
    title: "LinkedIn drives highest conversion efficiency",
    summary:
      "Acme Labs LinkedIn generated 134 conversion signals from 98.4K impressions—2.4x higher conversion density than Instagram and 1.4x higher than X.",
    impactLabel: "High Impact",
    metricBadge: "1.36 conv / 1K impr",
  },
  {
    id: "ins-2",
    category: "agent",
    title: "Lead Qualifier leads all AI agents in conversions",
    summary:
      "Lead Qualifier converted 18.4% of its high-intent replies into tracked conversion signals while operating across X and LinkedIn.",
    impactLabel: "Top Agent",
    metricBadge: "92 Efficiency",
  },
  {
    id: "ins-3",
    category: "strategy",
    title: "Reddit replies outperform standalone posts",
    summary:
      "Thread replies by Community Scout on u/acmelabs_hq achieved a 7.4% engagement rate, outperforming top-level broadcasts by 2.1x.",
    impactLabel: "Optimization",
    metricBadge: "+7.4% Eng. Rate",
  },
];

const MULTIPLIERS: Record<TimeRange, number> = {
  "7d": 0.28,
  "30d": 1,
  "90d": 2.75,
};

function buildTimeSeries(range: TimeRange): TimeSeriesPoint[] {
  const pointsCount = range === "7d" ? 7 : range === "30d" ? 12 : 12;
  const scale = MULTIPLIERS[range];
  const baseLabels7d = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const baseLabels30d = [
    "D1",
    "D4",
    "D7",
    "D10",
    "D13",
    "D16",
    "D19",
    "D22",
    "D25",
    "D28",
    "D29",
    "D30",
  ];
  const baseLabels90d = [
    "W1",
    "W2",
    "W3",
    "W4",
    "W5",
    "W6",
    "W7",
    "W8",
    "W9",
    "W10",
    "W11",
    "W12",
  ];

  const labels =
    range === "7d"
      ? baseLabels7d
      : range === "30d"
        ? baseLabels30d
        : baseLabels90d;

  const wave = [0.78, 0.84, 0.91, 0.88, 1.04, 1.12, 0.96, 1.18, 1.24, 1.15, 1.29, 1.35];

  return Array.from({ length: pointsCount }, (_, idx) => {
    const factor = wave[idx % wave.length] * (scale / (pointsCount / 12));
    return {
      date: `2026-12-${String(idx + 1).padStart(2, "0")}`,
      label: labels[idx],
      impressions: Math.round(28500 * factor),
      replies: Math.round(340 * factor),
      engagement: Math.round(1450 * factor),
      conversions: Math.round(28 * factor),
    };
  });
}

function formatCompact(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function getAnalyticsDataset(timeRange: TimeRange): AnalyticsDataset {
  const m = MULTIPLIERS[timeRange];

  const accounts = BASE_ACCOUNTS.map((acc) => ({
    ...acc,
    impressions: Math.round(acc.impressions * m),
    replies: Math.round(acc.replies * m),
    conversionSignals: Math.round(acc.conversionSignals * m),
  }));

  const agents = BASE_AGENTS.map((agent) => ({
    ...agent,
    actionsCount: Math.round(agent.actionsCount * m),
    repliesGenerated: Math.round(agent.repliesGenerated * m),
    engagementGenerated: Math.round(agent.engagementGenerated * m),
    conversionSignals: Math.round(agent.conversionSignals * m),
  }));

  const totalImpressions = accounts.reduce((sum, a) => sum + a.impressions, 0);
  const totalReplies = accounts.reduce((sum, a) => sum + a.replies, 0);
  const avgEngagement =
    accounts.reduce((sum, a) => sum + a.engagementRate, 0) / accounts.length;
  const totalConversions = accounts.reduce(
    (sum, a) => sum + a.conversionSignals,
    0
  );

  const timeSeries = buildTimeSeries(timeRange);

  return {
    timeRange,
    kpis: [
      {
        id: "impressions",
        label: "Total Impressions",
        value: totalImpressions,
        formattedValue: formatCompact(totalImpressions),
        deltaPercent: timeRange === "7d" ? 12.4 : timeRange === "30d" ? 18.2 : 31.5,
        trend: "up",
        sparkline: timeSeries.map((p) => p.impressions),
      },
      {
        id: "replies",
        label: "Replies & Interactions",
        value: totalReplies,
        formattedValue: formatCompact(totalReplies),
        deltaPercent: timeRange === "7d" ? 9.1 : timeRange === "30d" ? 14.8 : 22.0,
        trend: "up",
        sparkline: timeSeries.map((p) => p.replies),
      },
      {
        id: "engagement",
        label: "Avg. Engagement Rate",
        value: Number(avgEngagement.toFixed(1)),
        formattedValue: `${avgEngagement.toFixed(1)}%`,
        deltaPercent: timeRange === "7d" ? 0.6 : timeRange === "30d" ? 1.2 : 1.9,
        trend: "up",
        sparkline: timeSeries.map((p) => p.engagement),
      },
      {
        id: "conversions",
        label: "Conversion Signals",
        value: totalConversions,
        formattedValue: formatCompact(totalConversions),
        deltaPercent: timeRange === "7d" ? 15.8 : timeRange === "30d" ? 21.4 : 38.2,
        trend: "up",
        sparkline: timeSeries.map((p) => p.conversions),
      },
    ],
    timeSeries,
    accounts,
    agents,
    insights: INSIGHTS,
  };
}
