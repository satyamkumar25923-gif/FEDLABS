import type { ConnectionStatus } from "@/types/connections";

/**
 * Presentation rules for every connection status.
 *
 * `label` and `icon` carry the meaning on their own, so the colour is
 * reinforcement rather than the only signal. `action` is the single next step
 * we want the user to take - null means nothing is required of them.
 */
export type StatusPresentation = {
  label: string;
  color: string;
  /** Phosphor icon name, resolved by the component that renders it. */
  tone: "ok" | "warn" | "danger" | "info" | "idle";
  description: string;
  action: string | null;
};

export const STATUS: Record<ConnectionStatus, StatusPresentation> = {
  connected: {
    label: "Connected",
    color: "var(--status-ok)",
    tone: "ok",
    description: "Working normally. Nothing needed from you.",
    action: null,
  },
  connecting: {
    label: "Connecting",
    color: "var(--status-info)",
    tone: "info",
    description: "Waiting for authorization to finish.",
    action: null,
  },
  expiring_soon: {
    label: "Expiring soon",
    color: "var(--status-warn)",
    tone: "warn",
    description:
      "This token expires shortly. Reconnect now so scheduled posts do not fail.",
    action: "Reconnect",
  },
  expired: {
    label: "Expired",
    color: "var(--status-danger)",
    tone: "danger",
    description:
      "The token aged out and could not be refreshed. Nothing will publish until you reconnect.",
    action: "Reconnect",
  },
  revoked: {
    label: "Access revoked",
    color: "var(--status-danger)",
    tone: "danger",
    description:
      "Access was removed from the platform's own settings. Reconnecting will ask for permission again.",
    action: "Reconnect",
  },
  scope_insufficient: {
    label: "Limited access",
    color: "var(--status-warn)",
    tone: "warn",
    description:
      "Connected, but some permissions were not granted, so part of Unify cannot run on this account.",
    action: "Grant access",
  },
  rate_limited: {
    label: "Rate limited",
    color: "var(--status-warn)",
    tone: "warn",
    description:
      "The platform's request quota is used up for now. This clears on its own.",
    action: null,
  },
  error: {
    label: "Error",
    color: "var(--status-danger)",
    tone: "danger",
    description: "Something went wrong talking to this platform.",
    action: "Retry",
  },
};

/** "in 42 minutes", "4 days ago" - short relative time for dense UI. */
export function relativeTime(iso: string | null): string {
  if (!iso) return "never";
  const diff = new Date(iso).getTime() - Date.now();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const hours = Math.round(abs / 3600000);
  const days = Math.round(abs / 86400000);

  let value: string;
  if (mins < 1) value = "moments";
  else if (mins < 60) value = `${mins} min`;
  else if (hours < 24) value = `${hours} hr`;
  else value = `${days} day${days === 1 ? "" : "s"}`;

  if (value === "moments") return diff >= 0 ? "in moments" : "just now";
  return diff >= 0 ? `in ${value}` : `${value} ago`;
}
