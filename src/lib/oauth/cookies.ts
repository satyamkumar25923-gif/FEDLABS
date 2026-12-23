import "server-only";

/**
 * Name of the cookie holding a copy of the OAuth `state`.
 *
 * Lives here rather than in a route file because Next.js route modules may
 * only export route handlers and config - any other export is a build error.
 */
export const STATE_COOKIE = "oauth_state";

/**
 * Cookie options for the state.
 *
 * sameSite MUST be "lax". The OAuth callback is a cross-site top-level
 * navigation back from the provider; with "strict" the browser omits the
 * cookie entirely and every connection attempt fails with a confusing
 * "state missing" error. This is the single most common way a correct-looking
 * OAuth implementation breaks.
 */
export const stateCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api/oauth",
  maxAge: 600,
} as const;
