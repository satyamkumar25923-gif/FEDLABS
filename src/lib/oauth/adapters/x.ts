import "server-only";

import { z } from "zod";

import { expiresInToDate, providerGet, requireSetting } from "../flow";
import type { OAuthAdapter, ProviderIdentity, TokenSet } from "../types";

/**
 * X (formerly Twitter) OAuth2 adapter.
 *
 * Verified against https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code
 *
 * The traps, in the order they bite:
 *
 *  1. PKCE is not optional in practice. The authorize endpoint expects
 *     code_challenge and code_challenge_method; omit them and the flow fails
 *     with an unhelpful error.
 *
 *  2. `offline.access` or NO REFRESH TOKEN. X's docs: "If the scope
 *     offline.access is applied an OAuth 2.0 refresh token will be issued."
 *     Without it the access token dies after two hours and the user must
 *     reconnect by hand. It is marked required below for exactly that reason.
 *
 *  3. REFRESH TOKENS ARE SINGLE USE AND ROTATE. Each refresh returns a NEW
 *     refresh token and invalidates the old one. Two concurrent refreshes
 *     permanently brick the connection - which is precisely why
 *     getUsableAccessToken takes a single-flight lock before refreshing. Do
 *     not remove that lock.
 *
 *  4. Two different hosts. Authorization happens on x.com; the token endpoint
 *     and the API live on api.x.com. Mixing them up gives confusing 404s.
 *
 *  5. The authorization code is valid for THIRTY SECONDS. A slow callback -
 *     a cold serverless start, a debugger breakpoint - loses it.
 */

const xTokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().default("bearer"),
  expires_in: z.number().optional(),
  refresh_token: z.string().optional(),
  // Space-delimited, matching the authorize URL.
  scope: z.string().optional(),
});

/** api.x.com/2/users/me wraps everything in `data`. */
const xIdentitySchema = z.object({
  data: z.object({
    id: z.string().min(1),
    username: z.string().min(1),
    name: z.string().min(1),
    profile_image_url: z.string().optional(),
  }),
});

export const xAdapter: OAuthAdapter = {
  id: "x",

  // Trap 4: authorize on x.com, everything else on api.x.com.
  authorizeUrl: "https://x.com/i/oauth2/authorize",
  tokenUrl: "https://api.x.com/2/oauth2/token",
  revokeUrl: "https://api.x.com/2/oauth2/revoke",

  scopeDelimiter: " ",

  // Trap 1.
  pkce: "required",

  // X's docs: a confidential client authenticates with the Authorization
  // header. Our app type (Web App) is confidential, so Basic it is.
  clientAuth: "basic",

  credentials: async () => ({
    clientId: await requireSetting("X_CLIENT_ID"),
    clientSecret: await requireSetting("X_CLIENT_SECRET"),
  }),

  parseTokenResponse: (json: unknown, requestedScopes: string[]): TokenSet => {
    const parsed = xTokenSchema.parse(json);

    return {
      accessToken: parsed.access_token,
      // Trap 3: whatever comes back here REPLACES the stored value. The repo
      // layer overwrites rather than coalescing for this platform's sake.
      refreshToken: parsed.refresh_token ?? null,
      tokenType: parsed.token_type,
      // Two hours by default.
      expiresAt: expiresInToDate(parsed.expires_in),
      // X does not publish a refresh-token expiry in the response. Secondary
      // sources say roughly six months; we store null rather than record a
      // number the provider never told us.
      refreshTokenExpiresAt: null,
      scopes: parsed.scope
        ? parsed.scope.split(/\s+/).filter(Boolean)
        : requestedScopes,
    };
  },

  fetchIdentity: async (tokens: TokenSet): Promise<ProviderIdentity> => {
    // Requires the users.read scope, which is marked required in the registry.
    const json = await providerGet(
      xAdapter,
      "https://api.x.com/2/users/me?user.fields=profile_image_url",
      tokens.accessToken
    );
    const me = xIdentitySchema.parse(json).data;

    return {
      // The numeric id, never the username - handles are renamed and resold.
      providerAccountId: me.id,
      handle: `@${me.username}`,
      displayName: me.name,
      // X returns a _normal (48px) variant by default; ask for the larger one.
      avatarUrl: me.profile_image_url
        ? me.profile_image_url.replace("_normal", "_400x400")
        : null,
      accountType: "personal",
    };
  },

  refresh: "standard",
  defaultAccountType: "personal",
};
