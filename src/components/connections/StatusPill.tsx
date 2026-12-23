import {
  CheckCircle,
  Clock,
  Prohibit,
  SpinnerGap,
  Warning,
  WarningOctagon,
  type Icon,
} from "@phosphor-icons/react";
import type { ConnectionStatus } from "@/types/connections";
import { STATUS } from "./status";

/** Each status gets a distinct icon so colour is never the only signal. */
const ICONS: Record<ConnectionStatus, Icon> = {
  connected: CheckCircle,
  connecting: SpinnerGap,
  expiring_soon: Clock,
  expired: WarningOctagon,
  revoked: Prohibit,
  scope_insufficient: Warning,
  rate_limited: Clock,
  error: WarningOctagon,
};

export function StatusPill({ status }: { status: ConnectionStatus }) {
  const presentation = STATUS[status];
  const PillIcon = ICONS[status];

  return (
    <span
      className="dash-status-pill"
      style={{ ["--pill-color" as string]: presentation.color }}
    >
      <PillIcon
        weight="fill"
        size={12}
        aria-hidden="true"
        className={status === "connecting" ? "animate-spin" : undefined}
      />
      {presentation.label}
    </span>
  );
}
