import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";

export const metadata: Metadata = {
  title: "Channel performance | Unify",
  description: "Live YouTube channel analytics for the connected account.",
};

export default function AnalyticsPage() {
  return <AnalyticsView />;
}
