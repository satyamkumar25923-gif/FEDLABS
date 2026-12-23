import type { Metadata } from "next";
import { ConnectionsView } from "@/components/connections/ConnectionsView";

export const metadata: Metadata = {
  title: "Connections | Unify",
  description:
    "Connect and manage Reddit, X, LinkedIn and Instagram accounts from one dashboard.",
};

export default function ConnectionsPage() {
  return <ConnectionsView />;
}
