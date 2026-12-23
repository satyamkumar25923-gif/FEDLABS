/**
 * Connection domain model for Multi-Platform Connect.
 *
 * Shaped to survive the move from mock data to real OAuth2 (Step 2):
 * every field here is something a real provider token exchange can populate.
 * Nothing secret lives in this model - access/refresh tokens never leave the
 * server, so they are deliberately absent.
 */

export type PlatformId =
  | "reddit"
  | "x"
  | "linkedin"
  | "instagram"
  | "youtube"
  | "facebook";

/** What kind of account was authorized. Drives which capabilities are possible. */
export type AccountType =
  | "personal"
  | "company_page"
  | "business_instagram"
  | "youtube_channel"
  | "facebook_page";

/**
 * Lifecycle of a single authorized connection.
 *
 * `expired` vs `revoked` is a real distinction: expired means our token aged
 * out and a silent refresh failed, revoked means the user deliberately removed
 * access from the platform's own settings. Different copy, different urgency.
 */
export type ConnectionStatus =
  | "connected"
  | "connecting"
  | "expiring_soon"
  | "expired"
  | "revoked"
  | "scope_insufficient"
  | "rate_limited"
  | "error";

/** Product-level actions, derived from granted OAuth scopes - never hardcoded. */
export type Capability =
  | "read_profile"
  | "publish_posts"
  | "schedule_posts"
  | "read_insights"
  | "read_trends"
  | "manage_comments";

export type Connection = {
  id: string;
  platform: PlatformId;
  /** Display handle, e.g. "u/founder_alex", "@buildinpublic". */
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  accountType: AccountType;
  /** Which teammate authorized this. Single-user today, team-shaped for later. */
  ownedBy: string;
  /** Marked primary when one platform has several accounts. */
  isPrimary: boolean;
  status: ConnectionStatus;
  /** Exactly the scope strings the platform granted. */
  grantedScopes: string[];
  connectedAt: string;
  lastSyncedAt: string | null;
  /** ISO timestamp, or null where the platform issues non-expiring tokens. */
  tokenExpiresAt: string | null;
  /**
   * A refresh token is stored, so the access token is renewed automatically
   * and the user never has to reconnect on expiry.
   *
   * Exposed because without it the UI can only show a countdown, which reads
   * as "your connection is about to break" when in fact an hourly expiry with
   * a refresh token is completely routine.
   */
  canAutoRenew: boolean;
  /** Present on rate_limited - when the window resets. */
  rateLimitResetAt?: string | null;
  /** Human-readable detail for error/revoked states. */
  statusDetail?: string | null;
};

/** Aggregate health for the dashboard summary strip. */
export type ConnectionHealth = {
  total: number;
  healthy: number;
  needsAttention: number;
  platformsConnected: number;
  platformsAvailable: number;
};
