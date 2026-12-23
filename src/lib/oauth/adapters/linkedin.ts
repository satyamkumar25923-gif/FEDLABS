import "server-only";

import { z } from "zod";

import { expiresInToDate, providerGet, requireSetting } from "../flow";
import type { OAuthAdapter, ProviderIdentity, TokenSet } from "../types";

/**
 * LinkedIn OAuth2 adapter.
 *
 * Verified against
 * https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow
 * and the Sign In with OpenID Connect page.
 *
 * What makes LinkedIn different from every other platform here:
 *
 *  1. NO REFRESH TOKENS for ordinary apps. LinkedIn's words: "Programmatic
 *     refresh tokens are available for a limited set of partners." Everyone
 *     else gets a 60-day access token and then has to send the user through
 *     the whole flow again. `refresh: "none"` below is not a limitation of
 *     this code - it is the platform. The UI already has expiring_soon and
 *     expired states for exactly this.
 *
 *  2. Credentials go in the BODY, not a Basic header. The token endpoint
 *     expects client_id and client_secret as form fields; sending Basic
 *     instead returns an opaque 401.
 *
 *  3. Identity comes from OIDC, and the id field is `sub`, not `id`. There is
 *     no `id` in the response at all. `sub` is pairwise - the same person
 *     authorizing a different app gets a different value - so it identifies
 *     the account only within OUR app, which is all we need it for.
 *
 *  4. The old scope names (r_liteprofile, r_emailaddress) are gone. The
 *     current ones are the OIDC trio: openid, profile, email. Requesting a
 *     legacy name fails the authorization outright.
 *
 *  5. THERE IS NO PUBLIC HANDLE. Getting a vanity URL needs closed partner
 *     scopes, so we use the display name and say so honestly rather than
 *     fabricating a linkedin.com/in/... that may not resolve.
 */

const linkedinTokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().optional(),
  // Present for partners only - parsed in case the app is ever upgraded.
  refresh_token: z.string().optional(),
  refresh_token_expires_in: z.number().optional(),
  scope: z.string().optional(),
  token_type: z.string().default("Bearer"),
});

/** The OIDC userinfo shape. Note `sub`, not `id`. */
const linkedinIdentitySchema = z.object({
  sub: z.string().min(1),
  name: z.string().optional(),
  given_name: z.string().optional(),
  family_name: z.string().optional(),
  picture: z.string().optional(),
  email: z.string().optional(),
});

export const linkedinAdapter: OAuthAdapter = {
  id: "linkedin",

  authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization",
  tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
  // LinkedIn exposes no token revocation endpoint for standard apps; a user
  // revokes access from their own settings page.
  revokeUrl: null,

  // "URL-encoded, space-delimited", per the docs.
  scopeDelimiter: " ",

  // LinkedIn's authorization endpoint does not accept PKCE parameters for the
  // standard flow, so we do not send them.
  pkce: "none",

  // Trap 2.
  clientAuth: "body",

  credentials: async () => ({
    clientId: await requireSetting("LINKEDIN_CLIENT_ID"),
    clientSecret: await requireSetting("LINKEDIN_CLIENT_SECRET"),
  }),

  parseTokenResponse: (json: unknown, requestedScopes: string[]): TokenSet => {
    const parsed = linkedinTokenSchema.parse(json);

    return {
      accessToken: parsed.access_token,
      // Trap 1: null for everyone who is not a LinkedIn partner.
      refreshToken: parsed.refresh_token ?? null,
      tokenType: parsed.token_type,
      // 60 days, which is why this feels fine right up until it suddenly does
      // not and the user has to reconnect.
      expiresAt: expiresInToDate(parsed.expires_in),
      refreshTokenExpiresAt: expiresInToDate(parsed.refresh_token_expires_in),
      scopes: parsed.scope
        ? parsed.scope.split(/[\s,]+/).filter(Boolean)
        : requestedScopes,
    };
  },

  fetchIdentity: async (tokens: TokenSet): Promise<ProviderIdentity> => {
    const json = await providerGet(
      linkedinAdapter,
      "https://api.linkedin.com/v2/userinfo",
      tokens.accessToken
    );
    const me = linkedinIdentitySchema.parse(json);

    // LinkedIn composes `name` from the given and family names, and when a
    // profile has no family name it returns the literal string "undefined"
    // inside it - observed in practice as "badmosh undefined". Strip those
    // tokens rather than showing them to the user as part of their own name.
    const clean = (value: string | undefined): string =>
      (value ?? "")
        .replace(/\b(undefined|null)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();

    const displayName =
      clean(me.name) ||
      [clean(me.given_name), clean(me.family_name)].filter(Boolean).join(" ") ||
      "LinkedIn member";

    return {
      // Trap 3.
      providerAccountId: me.sub,
      // Trap 5: the display name, NOT an invented vanity URL.
      handle: displayName,
      displayName,
      avatarUrl: me.picture ?? null,
      accountType: "personal",
    };
  },

  // Trap 1.
  refresh: "none",
  defaultAccountType: "personal",
};
