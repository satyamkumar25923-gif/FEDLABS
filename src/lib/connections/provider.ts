import type {
  Connection,
  ConnectionHealth,
  ConnectionStatus,
  PlatformId,
} from "@/types/connections";
import { PLATFORM_ORDER } from "./platforms";
import type { SetupReadiness } from "./readiness";

/**
 * The seam between the UI and wherever connections actually live.
 *
 * Note the shape of `startConnect`: it returns a URL instead of a Connection.
 * That is not a style choice. Real OAuth is a full-page browser redirect to
 * the provider's own domain - the user leaves our app, logs in there, and
 * comes back minutes later (or never). There is no promise that can resolve
 * to a Connection, so the UI navigates and the callback route does the work.
 *
 * This is the single most important difference between a mocked OAuth flow
 * and a real one, and it is why the mock had to be deleted rather than
 * merely re-pointed.
 */
export interface ConnectionsProvider {
  list(): Promise<Connection[]>;
  /** Reports what is actually configured, so the UI never lies about readiness. */
  readiness(): Promise<SetupReadiness>;
  /** Returns the URL to navigate to. The caller performs the navigation. */
  startConnect(input: {
    platform: PlatformId;
    scopes?: string[];
    returnPath?: string;
  }): string;
  startReconnect(input: {
    connectionId: string;
    platform: PlatformId;
    scopes?: string[];
    returnPath?: string;
  }): string;
  disconnect(connectionId: string): Promise<void>;
  setPrimary(connectionId: string): Promise<void>;
}

/** Statuses that need the user to do something. Drives the attention count. */
const ATTENTION_STATUSES: ConnectionStatus[] = [
  "expired",
  "revoked",
  "scope_insufficient",
  "error",
  "expiring_soon",
];

export function needsAttention(c: Connection): boolean {
  return ATTENTION_STATUSES.includes(c.status);
}

export function summarizeHealth(connections: Connection[]): ConnectionHealth {
  const attention = connections.filter(needsAttention).length;
  return {
    total: connections.length,
    healthy: connections.length - attention,
    needsAttention: attention,
    platformsConnected: new Set(connections.map((c) => c.platform)).size,
    platformsAvailable: PLATFORM_ORDER.length,
  };
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return (await response.json()) as T;
}

/**
 * Talks to our own route handlers. Those handlers own every secret; this
 * class only ever sees token-free data.
 */
export class HttpConnectionsProvider implements ConnectionsProvider {
  async list(): Promise<Connection[]> {
    const data = await getJson<{ connections: Connection[] }>(
      "/api/connections"
    );
    return data.connections;
  }

  async readiness(): Promise<SetupReadiness> {
    return getJson<SetupReadiness>("/api/setup");
  }

  startConnect(input: {
    platform: PlatformId;
    scopes?: string[];
    returnPath?: string;
  }): string {
    const params = new URLSearchParams({ mode: "connect" });
    if (input.scopes?.length) params.set("scopes", input.scopes.join(","));
    if (input.returnPath) params.set("return", input.returnPath);
    return `/api/oauth/${input.platform}/start?${params}`;
  }

  startReconnect(input: {
    connectionId: string;
    platform: PlatformId;
    scopes?: string[];
    returnPath?: string;
  }): string {
    const params = new URLSearchParams({
      mode: "reconnect",
      connectionId: input.connectionId,
    });
    if (input.scopes?.length) params.set("scopes", input.scopes.join(","));
    if (input.returnPath) params.set("return", input.returnPath);
    return `/api/oauth/${input.platform}/start?${params}`;
  }

  async disconnect(connectionId: string): Promise<void> {
    const response = await fetch(`/api/connections/${connectionId}`, {
      method: "DELETE",
    });
    if (!response.ok) throw new Error("Could not disconnect that account.");
  }

  async setPrimary(connectionId: string): Promise<void> {
    const response = await fetch(
      `/api/connections/${connectionId}/primary`,
      { method: "POST" }
    );
    if (!response.ok) throw new Error("Could not set that account as primary.");
  }
}

export const connectionsProvider: ConnectionsProvider =
  new HttpConnectionsProvider();
