export type TimeRange = "7d" | "30d" | "90d";

export type SocialPlatform = "x" | "linkedin" | "instagram" | "reddit";

export type AnalyticsTab = "overview" | "accounts" | "agents" | "insights";

export type MetricKey = "impressions" | "replies" | "engagement" | "conversions";

export interface KpiMetric {
  id: MetricKey;
  label: string;
  value: number;
  formattedValue: string;
  deltaPercent: number;
  trend: "up" | "down" | "neutral";
  sparkline: number[];
}

export interface TimeSeriesPoint {
  date: string;
  label: string;
  impressions: number;
  replies: number;
  engagement: number;
  conversions: number;
}

export interface SocialAccountMetrics {
  accountId: string;
  handle: string;
  displayName: string;
  platform: SocialPlatform;
  followers: number;
  impressions: number;
  replies: number;
  engagementRate: number;
  conversionSignals: number;
  deltaPercent: number;
  topPostPreview: string;
}

export interface AiAgentMetrics {
  agentId: string;
  name: string;
  role: string;
  status: "active" | "paused";
  assignedAccounts: string[];
  actionsCount: number;
  repliesGenerated: number;
  engagementGenerated: number;
  conversionSignals: number;
  efficiencyScore: number;
  deltaPercent: number;
}

export interface AnalyticsInsight {
  id: string;
  category: "account" | "agent" | "strategy";
  title: string;
  summary: string;
  impactLabel: string;
  metricBadge: string;
}

export interface AnalyticsDataset {
  timeRange: TimeRange;
  kpis: KpiMetric[];
  timeSeries: TimeSeriesPoint[];
  accounts: SocialAccountMetrics[];
  agents: AiAgentMetrics[];
  insights: AnalyticsInsight[];
}
