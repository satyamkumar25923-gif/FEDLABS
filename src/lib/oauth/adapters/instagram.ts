import "server-only";

import { z } from "zod";

import { expiresInToDate, providerGet, requireSetting } from "../flow";
import type { OAuthAdapter, ProviderIdentity, TokenSet } from "../types";

/**
 * Instagram OAuth2 adapter, using INSTAGRAM LOGIN (not Facebook Login).
 *
 * Two different Instagram integrations exist and conflating them wastes an
 * afternoon:
 *
 *   - "Instagram API with Facebook Login" requires the account to be linked
 *     to a Facebook Page, and authorizes through facebook.com.
 *   - "Instagram API with Instagram Login" (this one) needs only an Instagram
 *     professional account - Business or Creator - and authorizes through
 *     instagram.com. Simpler, and the right default for a student society.
 *
 * The traps:
 *
 *  1. THE INSTAGRAM APP ID IS NOT THE META APP ID. They are different numbers
 *     in the same dashboard. Using the Meta app id here fails with an error
 *     that does not mention which id was wrong.
 *
 *  2. A PERSONAL ACCOUNT CANNOT CONNECT. The account must be switched to
 *     Business or Creator in the Instagram app first. This is the single most
 *     common support question for this integration.
 *
 *  3. THREE DIFFERENT HOSTS, one per stage: authorize on instagram.com, the
 *     short-lived token on api.instagram.com, and everything after that -
 *     including the long-lived exchange - on graph.instagram.com.
 *
 *  4. TOKENS MUST BE EXCHANGED, THEN REFRESHED, and neither is a standard
 *     OAuth refresh_token grant. The short-lived token lasts about an hour and
 *     is exchanged once for a 60-day token (`postExchange`). That long-lived
 *     token is then renewed by presenting ITSELF to a different endpoint -
 *     there is no refresh token anywhere in the flow, which is why `refresh`
 *     is "none" rather than "standard".
 *
 *  5. The scope names changed. The current ones are prefixed
 *     instagram_business_*; the older business_* names are deprecated.
 *
 * NOTE ON VERIFICATION: the endpoint URLs below could not be confirmed
 * against Meta's live documentation at build time - the overview page we
 * reached does not list them. They match the long-standing published values,
 * but confirm them against the Instagram Platform docs before relying on this
 * in production.
 */

const igTokenSchema = z.object({
  access_token: z.string().min(1),
  // The short-lived response returns a NUMERIC user_id; the long-lived one
  // does not return it at all.
  user_id: z.union([z.string(), z.number()]).optional(),
  permissions: z.union([z.string(), z.array(z.string())]).optional(),
  token_type: z.string().default("bearer"),
  expires_in: z.number().optional(),
});

const igIdentitySchema = z.object({
  id: z.string().min(1),
  username: z.string().min(1),
  name: z.string().optional(),
  account_type: z.string().optional(),
  profile_picture_url: z.string().optional(),
});

export const instagramAdapter: OAuthAdapter = {
  id: "instagram",

  // Trap 3: three hosts.
  authorizeUrl: "https://www.instagram.com/oauth/authorize",
  tokenUrl: "https://api.instagram.com/oauth/access_token",
  revokeUrl: null,

  scopeDelimiter: ",",

  pkce: "none",

  // Instagram's token endpoint takes the credentials as form fields.
  clientAuth: "body",

  // Trap 1: the INSTAGRAM app id, which is not the Meta app id.
  credentials: async () => ({
    clientId: await requireSetting("INSTAGRAM_APP_ID"),
    clientSecret: await requireSetting("INSTAGRAM_APP_SECRET"),
  }),

  parseTokenResponse: (json: unknown, requestedScopes: string[]): TokenSet => {
    const parsed = igTokenSchema.parse(json);

    const granted = Array.isArray(parsed.permissions)
      ? parsed.permissions
      : typeof parsed.permissions === "string"
        ? parsed.permissions.split(/[\s,]+/).filter(Boolean)
        : requestedScopes;

    return {
      accessToken: parsed.access_token,
      // Trap 4: no refresh token exists in this flow at any stage.
      refreshToken: null,
      tokenType: parsed.token_type,
      // The short-lived token is about an hour; postExchange replaces it.
      expiresAt: expiresInToDate(parsed.expires_in),
      refreshTokenExpiresAt: null,
      scopes: granted,
    };
  },

  /**
   * Trap 4, stage one: short-lived -> long-lived (~60 days).
   *
   * Without this the connection is dead within the hour. Note the host change
   * to graph.instagram.com and the Instagram-specific grant type.
   *
   * Failure keeps the short-lived token rather than throwing: an hour of
   * working connection beats none, and the stored expiry stays truthful.
   */
  postExchange: async (tokens: TokenSet): Promise<TokenSet> => {
    const clientSecret = await requireSetting("INSTAGRAM_APP_SECRET");

    const url = new URL("https://graph.instagram.com/access_token");
    url.searchParams.set("grant_type", "ig_exchange_token");
    url.searchParams.set("client_secret", clientSecret);
    url.searchParams.set("access_token", tokens.accessToken);

    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      if (!response.ok) {
        console.error("[instagram] long-lived exchange failed", response.status);
        return tokens;
      }

      const parsed = igTokenSchema.parse(await response.json());

      return {
        ...tokens,
        accessToken: parsed.access_token,
        expiresAt: expiresInToDate(parsed.expires_in),
      };
    } catch (error) {
      console.error("[instagram] long-lived exchange errored", error);
      return tokens;
    }
  },

  fetchIdentity: async (tokens: TokenSet): Promise<ProviderIdentity> => {
    const json = await providerGet(
      instagramAdapter,
      "https://graph.instagram.com/me?fields=id,username,name,account_type,profile_picture_url",
      tokens.accessToken
    );
    const me = igIdentitySchema.parse(json);

    return {
      providerAccountId: me.id,
      handle: `@${me.username}`,
      displayName: me.name || me.username,
      avatarUrl: me.profile_picture_url ?? null,
      // Trap 2: only professional accounts reach this point at all. Creator
      // and Business both map to the one business_instagram type we model -
      // the distinction does not change what the API allows, so adding a
      // domain type for it would be modelling noise.
      accountType: "business_instagram",
    };
  },

  // Trap 4: renewal is a bespoke call, not an OAuth refresh grant.
  refresh: "none",
  defaultAccountType: "business_instagram",
};
