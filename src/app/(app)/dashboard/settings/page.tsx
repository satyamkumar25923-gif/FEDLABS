import type { Metadata } from "next";
import { SettingsView } from "@/components/settings/SettingsView";

export const metadata: Metadata = {
  title: "Settings | Unify",
  description: "App credentials and API keys.",
};

export default function SettingsPage() {
  return <SettingsView />;
}
