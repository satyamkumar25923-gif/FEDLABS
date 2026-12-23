import type { Metadata } from "next";
import { TrendsView } from "@/components/trends/TrendsView";

export const metadata: Metadata = {
  title: "Trend intelligence | Unify",
  description:
    "Platform-specific YouTube trend analysis from the YouTube Data API.",
};

export default function TrendsPage() {
  return <TrendsView />;
}
