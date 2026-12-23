import "server-only";

import { z } from "zod";

import { expiresInToDate, providerGet, requireSetting } from "../flow";
import type { OAuthAdapter, ProviderIdentity, TokenSet } from "../types";

/**
 * Facebook (Meta) OAuth2 adapter.
 *
 * Verified against
 * https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow
 *
 * The realities that shape this integration, stated up front because they
 * change what the product can promise:
 *
 *  1. PAGES ONLY. Meta removed personal-profile posting for third-party apps
 *     years ago. "Connect your Facebook" means Pages you administer, not your
 *     timeline. There is no way around this and no scope that restores it.
 *
 *  2. NO TRENDS API. There is no equivalent of YouTube's mostPopular chart.
 *     Facebook contributes publishing and audience data; it cannot contribute
 *     trend discovery, and the registry says so.
 *
 *  3. NO REFRESH TOKENS. Meta uses a different model: a short-lived token is
 *     exchanged ONCE for a long-lived one (~60 days), and after that the user
 *     must re-authorize. That exchange is `postExchange` below - without it
 *     the connection dies in about an hour.
 *
 *  4. App Review gates most useful scopes. An app in Development mode works
 *     fully for its own admins, developers and testers, which is enough to
 *     build and demo with; going public needs review.
 *
 * The Graph version is pinned deliberately - see GRAPH_VERSION.
 */

/**
 * Pinned Graph API version.
 *
 * Meta ships breaking changes between versions and retires old ones after
 * about two years, so an unpinned URL silently changes behaviour underneath
 * you. v27.0 is what the current Login documentation uses. Bump this
 * deliberately, after reading the changelog - never automatically.
 */
const GRAPH_VERSION = "v27.0";

const facebookTokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().default("bearer"),
  expires_in: z.number().optional(),
});

const facebookIdentitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  picture: z
    .object({ data: z.object({ url: z.string().optional() }).optional() })
    .optional(),
});

export const facebookAdapter: OAuthAdapter = {
  id: "facebook",

  authorizeUrl: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`,
  tokenUrl: `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`,
  // Meta supports DELETE /{user-id}/permissions, which needs the user id and
  // so does not fit the single-URL shape here. Disconnecting removes our
  // stored tokens; the user can also revoke from Facebook settings.
  revokeUrl: null,

  // Meta accepts "a comma or space separated list"; comma is what their own
  // examples use.
  scopeDelimiter: ",",

  // Meta's manual flow does not document PKCE for this dialog.
  pkce: "none",

  // The token endpoint takes client_id and client_secret as query/body
  // parameters, not a Basic header.
  clientAuth: "body",

  credentials: async () => ({
    clientId: await requireSetting("FACEBOOK_APP_ID"),
    clientSecret: await requireSetting("FACEBOOK_APP_SECRET"),
  }),

  parseTokenResponse: (json: unknown, requestedScopes: string[]): TokenSet => {
    const parsed = facebookTokenSchema.parse(json);

    return {
      accessToken: parsed.access_token,
      // Trap 3: Meta issues no refresh token, ever. The long-lived token IS
      // the durability story, and it is obtained in postExchange below.
      refreshToken: null,
      tokenType: parsed.token_type,
      expiresAt: expiresInToDate(parsed.expires_in),
      refreshTokenExpiresAt: null,
      // Meta does not echo granted scopes in the token response. What the user
      // actually approved is read from /me/permissions after connecting; until
      // then the requested list is the best available answer.
      scopes: requestedScopes,
    };
  },

  /**
   * Trap 3: upgrade the short-lived token to a long-lived one.
   *
   * Without this the connection expires in roughly an hour. With it, about 60
   * days. This is a server-side call because it carries the app secret.
   *
   * If the exchange fails we keep the short-lived token rather than throwing:
   * a connection that works for an hour is strictly better than no connection,
   * and the expiry shown in the UI will tell the truth about it either way.
   */
  postExchange: async (tokens: TokenSet): Promise<TokenSet> => {
    const clientId = await requireSetting("FACEBOOK_APP_ID");
    const clientSecret = await requireSetting("FACEBOOK_APP_SECRET");

    const url = new URL(
      `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`
    );
    url.searchParams.set("grant_type", "fb_exchange_token");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("client_secret", clientSecret);
    url.searchParams.set("fb_exchange_token", tokens.accessToken);

    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      if (!response.ok) {
        console.error(
          "[facebook] long-lived token exchange failed",
          response.status
        );
        return tokens;
      }

      const parsed = facebookTokenSchema.parse(await response.json());

      return {
        ...tokens,
        accessToken: parsed.access_token,
        expiresAt: expiresInToDate(parsed.expires_in),
      };
    } catch (error) {
      console.error("[facebook] long-lived token exchange errored", error);
      return tokens;
    }
  },

  fetchIdentity: async (tokens: TokenSet): Promise<ProviderIdentity> => {
    const json = await providerGet(
      facebookAdapter,
      `https://graph.facebook.com/${GRAPH_VERSION}/me?fields=id,name,picture.width(400).height(400)`,
      tokens.accessToken
    );
    const me = facebookIdentitySchema.parse(json);

    return {
      // App-scoped id: stable for this app, different for any other. That is
      // exactly the scope we need it at.
      providerAccountId: me.id,
      handle: me.name,
      displayName: me.name,
      avatarUrl: me.picture?.data?.url ?? null,
      // The person authorizes; the Pages they administer are fetched
      // separately via /me/accounts once pages_show_list is granted.
      accountType: "personal",
    };
  },

  // Trap 3: there is nothing to refresh with.
  refresh: "none",
  defaultAccountType: "personal",
};
