import "server-only";

import type { AccountType, PlatformId } from "@/types/connections";

/**
 * The shape every OAuth provider gets normalized into.
 *
 * Providers disagree about almost everything: Reddit returns `scope` as a
 * space-separated string, LinkedIn often returns no scope at all, X rotates
 * the refresh token on every use. The adapter's job is to absorb that so the
 * rest of the app only ever sees this one clean type.
 */
export type TokenSet = {
  accessToken: string;
  /** Null when the provider issues none (LinkedIn for non-partners). */
  refreshToken: string | null;
  tokenType: string;
  /** Absolute time, computed from the provider's relative `expires_in`. */
  expiresAt: Date | null;
  refreshTokenExpiresAt: Date | null;
  /** What the provider ACTUALLY granted - not what we asked for. */
  scopes: string[];
};

/** Who the tokens belong to, as the provider reports it. */
export type ProviderIdentity = {
  /**
   * The provider's own stable id for this account. Part of our upsert key.
   * Never the handle - people rename themselves, ids do not change.
   */
  providerAccountId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  accountType: AccountType;
};

/** Raised when a platform's client id/secret are not configured. */
export class OAuthConfigError extends Error {
  constructor(varName: string) {
    super(`Missing ${varName}. Add it with: vercel env add ${varName}`);
    this.name = "OAuthConfigError";
  }
}

/** Raised when the provider rejects or fails a request. */
export class OAuthProviderError extends Error {
  readonly status: number;
  /** Provider error code, e.g. "invalid_grant". Safe to branch on. */
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "OAuthProviderError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Everything that differs between providers, in one object per platform.
 *
 * If adding a new platform requires touching anything other than a new file
 * here plus a registry line, this abstraction has failed and should be fixed
 * before adding the platform.
 */
export type OAuthAdapter = {
  id: PlatformId;

  /** Where we send the user's browser to log in and approve. */
  authorizeUrl: string;
  /** Server-to-server endpoint that turns a code into tokens. */
  tokenUrl: string;
  /** Where to tell the provider to forget a token. Null if unsupported. */
  revokeUrl: string | null;

  /**
   * How to join the scope list in the authorize URL.
   * Reddit uses ","; the OAuth2 spec says " " and everyone else follows it.
   */
  scopeDelimiter: " " | ",";

  /**
   * PKCE support. "required" means we always send a code challenge.
   * X mandates it. We prefer it everywhere it is accepted.
   */
  pkce: "required" | "none";

  /**
   * How client credentials reach the token endpoint.
   * "basic" = HTTP Basic header (Reddit, X). "body" = form fields (LinkedIn).
   * Sending the wrong one is a 401 with an unhelpful message.
   */
  clientAuth: "basic" | "body";

  /** Extra query params on the authorize URL. Reddit: duration=permanent. */
  extraAuthorizeParams?: Record<string, string>;

  /** Extra outbound headers. Reddit blocks requests without a real User-Agent. */
  headers?: () => Record<string, string>;

  /** Reads env. Throws OAuthConfigError naming the var, never its value. */
  credentials: () => Promise<{ clientId: string; clientSecret: string }>;

  /** Normalize the provider's token JSON into our TokenSet. */
  parseTokenResponse: (json: unknown, requestedScopes: string[]) => TokenSet;

  /** Second-stage exchange, e.g. Instagram short-lived -> long-lived. */
  postExchange?: (tokens: TokenSet) => Promise<TokenSet>;

  /** Fetch the account's identity using a fresh access token. */
  fetchIdentity: (tokens: TokenSet) => Promise<ProviderIdentity>;

  /**
   * "none" means the provider will not refresh for us, so the user must fully
   * re-authorize when the token expires. LinkedIn for non-partners.
   */
  refresh: "standard" | "none";

  defaultAccountType: AccountType;
};
