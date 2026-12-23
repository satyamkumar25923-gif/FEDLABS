import type { Metadata } from "next";
import { AnalyticsDashboard } from "@/components/analytics/AnalyticsDashboard";

export const metadata: Metadata = {
  title: "Analytics | Unify by FED Labs",
  description:
    "Monitor and evaluate marketing performance across connected social media accounts and AI agents.",
};

export default function AnalyticsPage() {
  return <AnalyticsDashboard />;
}
