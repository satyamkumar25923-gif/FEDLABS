import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { PLATFORMS } from "@/lib/connections/platforms";
import { buildAuthorizeUrl, createPkcePair, createState } from "@/lib/oauth/flow";
import { buildRedirectUri, resultUrl, safeReturnPath } from "@/lib/oauth/redirect";
import { getAdapter } from "@/lib/oauth/registry";
import { saveState } from "@/lib/oauth/state-store";
import { DatabaseNotConfiguredError } from "@/lib/db/client";
import { OAuthConfigError } from "@/lib/oauth/types";
import { STATE_COOKIE, stateCookieOptions } from "@/lib/oauth/cookies";

/**
 * STEP 1 of OAuth2: send the user to the provider.
 *
 * We generate two secrets here and keep both server-side:
 *   state         - proves the callback we later receive is one we started
 *   code_verifier - proves the code redeemer is us (PKCE)
 *
 * Only the state (in a cookie) and the HASH of the verifier (in the URL)
 * ever leave this server.
 */
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/oauth/[platform]/start">
) {
  // Next 16: params is a Promise.
  const { platform } = await ctx.params;

  const adapter = getAdapter(platform);
  if (!adapter) {
    return NextResponse.json({ error: "Unknown platform" }, { status: 404 });
  }

  const url = new URL(request.url);
  const returnPath = safeReturnPath(url.searchParams.get("return"));
  const mode = url.searchParams.get("mode") === "reconnect" ? "reconnect" : "connect";
  const reconnectConnectionId = url.searchParams.get("connectionId");

  try {
    const userId = getCurrentUserId();
    const redirectUri = buildRedirectUri(adapter.id);

    // Fail fast on configuration BEFORE writing anything. credentials()
    // throws OAuthConfigError naming the missing variable, so a missing
    // client id reports "config_error" rather than a confusing database or
    // exchange failure later on.
    await adapter.credentials();

    // Resolve scopes from OUR registry, never straight from the query string.
    //
    // LEAST PRIVILEGE: by default we request ONLY the required scopes. An
    // optional scope is requested solely when the user explicitly opted into
    // it in the pre-flight screen.
    //
    // This is not just hygiene. Every extra scope is one more thing the user
    // must agree to, and on Google the youtube.* scopes are classed
    // "sensitive", so each one requested while the app is unverified adds
    // friction to the consent screen and to eventual verification review.
    // Requesting a permission the code never exercises is indefensible.
    //
    // App-review-gated scopes are never requested: asking for an unapproved
    // scope makes the provider reject the whole authorization.
    const definition = PLATFORMS[adapter.id];
    const askedFor = (url.searchParams.get("scopes") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const scopes = definition.scopes
      .filter((s) => !s.needsAppReview)
      .filter((s) => s.required || askedFor.includes(s.scope))
      .map((s) => s.scope);

    const state = createState();
    const pkce = adapter.pkce === "required" ? createPkcePair() : null;

    await saveState({
      state,
      userId,
      platform: adapter.id,
      codeVerifier: pkce?.verifier ?? null,
      requestedScopes: scopes,
      redirectUri,
      returnPath,
      mode,
      reconnectConnectionId,
    });

    const authorizeUrl = await buildAuthorizeUrl({
      adapter,
      scopes,
      state,
      redirectUri,
      codeChallenge: pkce?.challenge,
    });

    const response = NextResponse.redirect(authorizeUrl, 302);

    // Second copy of the state, bound to THIS browser. The DB row alone
    // proves we issued the state; the cookie proves the callback arrived in
    // the same browser that started it, so a leaked callback URL is useless
    // elsewhere.
    //
    // sameSite MUST be "lax", not "strict": the callback is a cross-site
    // top-level navigation back from the provider, and "strict" would omit
    // the cookie, breaking every single connection attempt.
    response.cookies.set(STATE_COOKIE, state, stateCookieOptions);

    return response;
  } catch (error) {
    const code =
      error instanceof OAuthConfigError || error instanceof DatabaseNotConfiguredError
        ? "config_error"
        : "exchange_failed";
    console.error(`[oauth:${adapter.id}:start]`, error);
    return NextResponse.redirect(
      new URL(resultUrl(returnPath, code, adapter.id), url.origin),
      302
    );
  }
}
