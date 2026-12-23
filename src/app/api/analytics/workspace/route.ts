import { NextResponse } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { listConnections } from "@/lib/connections/repo";
import { CAPABILITIES } from "@/lib/platforms/capabilities";
import { buildAccountSnapshot, type AccountSnapshot } from "@/lib/platforms/snapshot";

/**
 * Every connected account, in one response.
 *
 * Two decisions worth stating:
 *
 * 1. Snapshots are built CONCURRENTLY, because they are independent network
 *    calls and doing them in series makes the page's latency the sum of every
 *    platform rather than the slowest one.
 *
 * 2. One platform failing must never blank the page. buildAccountSnapshot
 *    captures its own failures into the snapshot's `state`, so a rejected
 *    promise here would be a bug rather than an expected case - but
 *    allSettled is used anyway, because a page that renders five platforms
 *    and one error beats a page that renders nothing.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const userId = getCurrentUserId();

  const connections = await listConnections(userId);

  if (connections.length === 0) {
    return NextResponse.json({
      state: "no_connections",
      accounts: [],
      totals: null,
    });
  }

  const settled = await Promise.allSettled(
    connections.map((connection) => buildAccountSnapshot(userId, connection))
  );

  const accounts: AccountSnapshot[] = [];
  for (const [index, result] of settled.entries()) {
    if (result.status === "fulfilled") {
      accounts.push(result.value);
      continue;
    }

    // Should be unreachable - buildAccountSnapshot handles its own errors.
    const connection = connections[index];
    console.error("[workspace] snapshot rejected", connection.platform, result.reason);
    accounts.push({
      connectionId: connection.id,
      platform: connection.platform,
      handle: connection.handle,
      displayName: connection.displayName,
      avatarUrl: connection.avatarUrl,
      isPrimary: connection.isPrimary,
      state: "error",
      reason: "Something failed while reading this account.",
      remedy: null,
      metrics: [],
      recent: [],
    });
  }

  /**
   * Cross-platform totals, with a deliberate restriction.
   *
   * Summing audience across platforms is defensible; summing engagement or
   * views across platforms is not, because each platform counts a "view"
   * differently and the total would be a number with no meaning. So only
   * audience is totalled, and the response says how many platforms actually
   * contributed to it - otherwise a total of 112 looks like a whole-workspace
   * figure when it came from one of six accounts.
   */
  const measurable = accounts.filter((a) => a.state === "ok");
  const audienceMetrics = measurable
    .map((a) => a.metrics.find((m) => m.key === "subscribers" || m.key === "followers"))
    .filter((m): m is NonNullable<typeof m> => Boolean(m) && m!.value !== null);

  return NextResponse.json({
    state: "ok",
    accounts,
    totals: {
      connectedAccounts: accounts.length,
      reportingAccounts: measurable.length,
      audience: audienceMetrics.reduce((sum, m) => sum + (m.value ?? 0), 0),
      audienceFrom: audienceMetrics.length,
    },
    /** Capability table, so the client renders the same explanations. */
    capabilities: CAPABILITIES,
  });
}
