import "server-only";

import { z } from "zod";

import { expiresInToDate, providerGet, requireSetting } from "../flow";
import type { OAuthAdapter, ProviderIdentity, TokenSet } from "../types";

/**
 * Google OAuth2 adapter, used to connect a YouTube channel.
 *
 * THE TRAP, and it is the exact analogue of Reddit's `duration=permanent`:
 *
 *   Google only returns a refresh_token when BOTH of these are sent on the
 *   authorize URL:
 *       access_type=offline     -> "I want to act when the user is away"
 *       prompt=consent          -> "ask again, even if they already agreed"
 *
 *   With access_type=offline alone, Google returns a refresh token only on
 *   the very FIRST authorization for that user+client. Re-authorize later and
 *   you silently get an access token with no refresh token, so the connection
 *   dies in an hour and the bug is invisible in development because your
 *   first test worked. Sending prompt=consent every time makes it
 *   deterministic.
 *
 * Second thing worth knowing: YouTube scopes are classed "sensitive", so an
 * unverified app can only be used by test users added to the OAuth consent
 * screen (up to 100). That is perfectly fine for development - you do not
 * need Google's verification review to build and test this.
 */

const googleTokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().default("Bearer"),
  expires_in: z.number().optional(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
  id_token: z.string().optional(),
});

/** We read the YouTube channel rather than the Google profile: the channel is
 *  the thing being connected, and its id is what every later API call needs. */
const youtubeChannelSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        snippet: z.object({
          title: z.string(),
          customUrl: z.string().optional(),
          thumbnails: z
            .object({
              default: z.object({ url: z.string() }).optional(),
              medium: z.object({ url: z.string() }).optional(),
            })
            .optional(),
        }),
      })
    )
    .optional(),
});

/** Basic Google profile, used when the account has no YouTube channel. */
const userinfoSchema = z.object({
  sub: z.string().min(1),
  name: z.string().optional(),
  email: z.string().optional(),
  picture: z.string().optional(),
});

export const googleAdapter: OAuthAdapter = {
  id: "youtube",

  authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
  revokeUrl: "https://oauth2.googleapis.com/revoke",

  scopeDelimiter: " ",

  pkce: "required",

  // Google accepts credentials in the form body for web-server clients.
  clientAuth: "body",

  // Both of these, every time. See the note above.
  extraAuthorizeParams: {
    access_type: "offline",
    prompt: "consent",
    // Ask Google to return the account picker rather than silently reusing a
    // signed-in session, so connecting a second channel is actually possible.
    include_granted_scopes: "true",
  },

  // Resolved from the environment first, then the encrypted settings store,
  // so credentials can be set from the Settings page without a redeploy.
  credentials: async () => ({
    clientId: await requireSetting("GOOGLE_CLIENT_ID"),
    clientSecret: await requireSetting("GOOGLE_CLIENT_SECRET"),
  }),

  parseTokenResponse: (json: unknown, requestedScopes: string[]): TokenSet => {
    const parsed = googleTokenSchema.parse(json);

    return {
      accessToken: parsed.access_token,
      refreshToken: parsed.refresh_token ?? null,
      tokenType: parsed.token_type,
      expiresAt: expiresInToDate(parsed.expires_in),
      // Google refresh tokens do not expire on a timer for published apps.
      // They DO expire after 7 days while the consent screen is in "Testing",
      // which surprises people - the connection just stops working a week
      // later. Publishing the app to "In production" removes that.
      refreshTokenExpiresAt: null,
      scopes: parsed.scope
        ? parsed.scope.split(/\s+/).filter(Boolean)
        : requestedScopes,
    };
  },

  fetchIdentity: async (tokens: TokenSet): Promise<ProviderIdentity> => {
    const json = await providerGet(
      googleAdapter,
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      tokens.accessToken
    );
    const parsed = youtubeChannelSchema.parse(json);
    const channel = parsed.items?.[0];

    if (channel) {
      const thumbnails = channel.snippet.thumbnails;
      return {
        providerAccountId: channel.id,
        handle: channel.snippet.customUrl ?? channel.snippet.title,
        displayName: channel.snippet.title,
        avatarUrl: thumbnails?.medium?.url ?? thumbnails?.default?.url ?? null,
        accountType: "youtube_channel",
      };
    }

    /**
     * No channel on this Google account.
     *
     * This used to throw, which was wrong. A Google account only gets a
     * YouTube channel once the user explicitly creates one, so "authorized
     * successfully but has no channel" is an ordinary state, not an error -
     * and throwing here discarded a perfectly good set of tokens.
     *
     * It also discarded tokens that are genuinely useful: YouTube's trending
     * data (chart=mostPopular) is public and needs only a valid token, not a
     * channel. So the connection is kept, labelled with the Google account,
     * and the missing channel is reported as a status detail. Trend
     * intelligence works; channel analytics correctly says there is nothing
     * to report on.
     */
    const profile = userinfoSchema.parse(
      await providerGet(
        googleAdapter,
        "https://www.googleapis.com/oauth2/v3/userinfo",
        tokens.accessToken
      )
    );

    return {
      providerAccountId: profile.sub,
      handle: profile.email ?? profile.name ?? "Google account",
      displayName: profile.name ?? profile.email ?? "Google account",
      avatarUrl: profile.picture ?? null,
      accountType: "personal",
    };
  },

  refresh: "standard",
  defaultAccountType: "youtube_channel",
};
