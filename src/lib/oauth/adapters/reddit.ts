import "server-only";

import { z } from "zod";

import { expiresInToDate, providerGet, requireSetting } from "../flow";
import type { OAuthAdapter, ProviderIdentity, TokenSet } from "../types";

/**
 * Reddit OAuth2 adapter - our reference implementation.
 *
 * Reddit has three traps that cost people hours. All three are handled here:
 *
 *  1. `duration=permanent` on the AUTHORIZE url. Without it Reddit issues an
 *     access token and NO refresh token, so the connection silently dies an
 *     hour later. There is no way to add it afterwards - the user must
 *     re-authorize. This is the single most common Reddit OAuth mistake.
 *
 *  2. A descriptive `User-Agent` on EVERY request. Reddit aggressively blocks
 *     generic or missing agents, returning 429 or 403 with no explanation.
 *     Their documented format is:
 *         <platform>:<app id>:<version> (by /u/<reddit username>)
 *
 *  3. Scopes are joined with "," not " ". Reddit predates the convention that
 *     the rest of the OAuth world settled on.
 *
 * Also note the token endpoint lives on www.reddit.com while the API lives on
 * oauth.reddit.com. Using the wrong host returns confusing 404s.
 */

/**
 * Reddit's token response. Parsed with zod because this JSON crosses a trust
 * boundary - it is attacker-influenced input from outside our system, and
 * hand-written property access would happily read `undefined` into a token.
 */
const redditTokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().default("bearer"),
  expires_in: z.number().optional(),
  // Present only when duration=permanent was sent.
  refresh_token: z.string().optional(),
  // Space-separated, despite the comma used in the authorize URL.
  scope: z.string().optional(),
});

const redditIdentitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  icon_img: z.string().optional(),
  snoovatar_img: z.string().optional(),
});

export const redditAdapter: OAuthAdapter = {
  id: "reddit",

  authorizeUrl: "https://www.reddit.com/api/v1/authorize",
  tokenUrl: "https://www.reddit.com/api/v1/access_token",
  revokeUrl: "https://www.reddit.com/api/v1/revoke_token",

  // Trap 3.
  scopeDelimiter: ",",

  // Reddit supports PKCE, and we use it everywhere it is accepted even though
  // we are a confidential client holding a secret. Defence in depth.
  pkce: "required",

  // Reddit wants HTTP Basic for client credentials. Sending them in the body
  // instead returns a bare 401 with no hint about why.
  clientAuth: "basic",

  // Trap 1. Without this there is no refresh token.
  extraAuthorizeParams: { duration: "permanent" },

  // Trap 2.
  headers: () => ({
    "User-Agent": process.env.OAUTH_USER_AGENT ?? "web:fedlabs-unify:v0.1",
  }),

  // Resolved from the environment first, then the encrypted settings store,
  // so credentials can be set from the Settings page without a redeploy.
  credentials: async () => ({
    clientId: await requireSetting("REDDIT_CLIENT_ID"),
    clientSecret: await requireSetting("REDDIT_CLIENT_SECRET"),
  }),

  parseTokenResponse: (json: unknown, requestedScopes: string[]): TokenSet => {
    const parsed = redditTokenSchema.parse(json);

    return {
      accessToken: parsed.access_token,
      refreshToken: parsed.refresh_token ?? null,
      tokenType: parsed.token_type,
      expiresAt: expiresInToDate(parsed.expires_in),
      // Reddit refresh tokens do not expire on their own; they are valid
      // until the user revokes them.
      refreshTokenExpiresAt: null,
      // Trust what Reddit says it granted, not what we asked for. A user can
      // decline individual scopes on the consent screen.
      scopes: parsed.scope ? parsed.scope.split(/\s+/).filter(Boolean) : requestedScopes,
    };
  },

  fetchIdentity: async (tokens: TokenSet): Promise<ProviderIdentity> => {
    // Note the oauth. host - www.reddit.com would 404 here.
    const json = await providerGet(
      redditAdapter,
      "https://oauth.reddit.com/api/v1/me",
      tokens.accessToken
    );
    const me = redditIdentitySchema.parse(json);

    // Reddit returns avatar URLs with HTML-escaped query strings.
    const rawAvatar = me.snoovatar_img || me.icon_img || "";
    const avatarUrl = rawAvatar ? rawAvatar.replaceAll("&amp;", "&") : null;

    return {
      // The opaque id, never the name: people rename themselves.
      providerAccountId: me.id,
      handle: `u/${me.name}`,
      displayName: me.name,
      avatarUrl,
      accountType: "personal",
    };
  },

  refresh: "standard",
  defaultAccountType: "personal",
};
