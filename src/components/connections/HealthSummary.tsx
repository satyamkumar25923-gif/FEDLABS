import {
  CheckCircle,
  PlugsConnected,
  SquaresFour,
  Warning,
  type Icon,
} from "@phosphor-icons/react";
import type { ConnectionHealth } from "@/types/connections";
import { PLATFORMS } from "@/lib/connections/platforms";
import type { PlatformId } from "@/types/connections";

/** Names what is left, not a fixed list that goes stale the moment you connect. */
function platformCaption(remaining: PlatformId[]): string {
  if (remaining.length === 0) return "All platforms connected";
  const names = remaining.map((p) => PLATFORMS[p].name);
  if (names.length <= 3) return `${names.join(", ")} left to set up`;
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more left to set up`;
}

function StatTile({
  label,
  value,
  caption,
  icon: TileIcon,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  caption: string;
  icon: Icon;
  tone?: "neutral" | "ok" | "warn";
}) {
  const valueColor =
    tone === "ok"
      ? "text-[var(--status-ok)]"
      : tone === "warn"
        ? "text-[var(--status-warn)]"
        : "text-white";

  return (
    <div className="dash-card">
      <div className="flex items-start justify-between gap-2">
        <p className="dash-label">{label}</p>
        <TileIcon
          weight="fill"
          size={16}
          className="shrink-0 text-white/35"
          aria-hidden="true"
        />
      </div>
      <p className={`mt-2 font-display text-3xl font-semibold ${valueColor}`}>
        {value}
      </p>
      <p className="mt-1 text-xs leading-snug text-white/45">{caption}</p>
    </div>
  );
}

export function HealthSummary({
  health,
  remaining = [],
}: {
  health: ConnectionHealth;
  /** Platforms with no account yet, so the caption can name them. */
  remaining?: PlatformId[];
}) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile
        label="Connected accounts"
        value={health.total}
        caption="Across all platforms"
        icon={PlugsConnected}
      />
      <StatTile
        label="Healthy"
        value={health.healthy}
        caption="Working normally"
        icon={CheckCircle}
        tone={health.healthy > 0 ? "ok" : "neutral"}
      />
      <StatTile
        label="Need attention"
        value={health.needsAttention}
        caption={
          health.needsAttention > 0
            ? "Expired, revoked or limited"
            : "Nothing to fix"
        }
        icon={Warning}
        tone={health.needsAttention > 0 ? "warn" : "neutral"}
      />
      <StatTile
        label="Platforms"
        value={`${health.platformsConnected}/${health.platformsAvailable}`}
        caption={platformCaption(remaining)}
        icon={SquaresFour}
      />
    </div>
  );
}
