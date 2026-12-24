import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { getSetting, type SettingKey } from "@/lib/settings/store";
import {
  OAuthConfigError,
  OAuthProviderError,
  type OAuthAdapter,
  type TokenSet,
} from "./types";

/**
 * The provider-agnostic half of OAuth 2.0 Authorization Code + PKCE.
 *
 * Everything here is identical for every provider. Everything that differs
 * lives in an adapter. Keeping it this way means a security fix is applied
 * once, not four times - the main reason we do not copy a route per platform.
 */

/* -------------------------------------------------------------------------
 * Step 1: the random values
 * ---------------------------------------------------------------------- */

/**
 * `state` is CSRF protection for the authorization request.
 *
 * The threat: an attacker starts an authorization with THEIR account, gets the
 * callback URL, and tricks you into visiting it. Without state, your dashboard
 * silently links the attacker's account - and anything you then "post to your
 * Reddit" actually posts to theirs. With state, we only accept callbacks
 * carrying a value we generated and stored, so a forged one is rejected.
 *
 * 32 bytes = 256 bits. Not guessable.
 */
export function createState(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * PKCE - Proof Key for Code Exchange. Two values:
 *
 *   verifier  : a random secret we keep on the server
 *   challenge : SHA-256(verifier), sent publicly in the authorize URL
 *
 * The threat it stops: someone intercepting the authorization code as it comes
 * back through the browser (a malicious extension, a leaky referrer, shoulder
 * surfing the URL bar). With PKCE the code alone is worthless - redeeming it
 * also requires the verifier, which never left our server.
 *
 * PKCE was designed for mobile apps that cannot hold a client secret, but it
 * is now recommended for every client type, so we use it wherever accepted.
 */
export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

/* -------------------------------------------------------------------------
 * Step 2: build the URL we send the user's browser to
 * ---------------------------------------------------------------------- */

export async function buildAuthorizeUrl(input: {
  adapter: OAuthAdapter;
  scopes: string[];
  state: string;
  redirectUri: string;
  codeChallenge?: string;
}): Promise<string> {
  const { adapter, scopes, state, redirectUri, codeChallenge } = input;
  const { clientId } = await adapter.credentials();

  const url = new URL(adapter.authorizeUrl);
  const params = url.searchParams;

  // response_type=code selects the Authorization Code flow. The older
  // "implicit" flow (response_type=token) put tokens straight in the URL and
  // is deprecated precisely because URLs leak.
  params.set("response_type", "code");
  params.set("client_id", clientId);
  params.set("redirect_uri", redirectUri);
  params.set("scope", scopes.join(adapter.scopeDelimiter));
  params.set("state", state);

  if (adapter.pkce === "required") {
    if (!codeChallenge) {
      throw new Error(`${adapter.id} requires PKCE but no challenge was given.`);
    }
    params.set("code_challenge", codeChallenge);
    // "S256" = hashed. The spec also allows "plain", which offers no
    // protection at all. Never use plain.
    params.set("code_challenge_method", "S256");
  }

  for (const [key, value] of Object.entries(adapter.extraAuthorizeParams ?? {})) {
    params.set(key, value);
  }

  return url.toString();
}

/* -------------------------------------------------------------------------
 * Step 3: swap the code for tokens (server-to-server, never from a browser)
 * ---------------------------------------------------------------------- */

async function buildTokenHeaders(adapter: OAuthAdapter): Promise<Headers> {
  const headers = new Headers({
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
    // Reddit rejects requests without a descriptive User-Agent, and every
    // provider prefers one. Identifies our app in their logs.
    "User-Agent": process.env.OAUTH_USER_AGENT ?? "fedlabs-unify/0.1",
    ...adapter.headers?.(),
  });

  if (adapter.clientAuth === "basic") {
    const { clientId, clientSecret } = await adapter.credentials();
    // HTTP Basic: base64("id:secret"). This is why the exchange MUST happen
    // server-side - the secret is right here in the header.
    const encoded = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    headers.set("Authorization", `Basic ${encoded}`);
  }

  return headers;
}

async function withBodyCredentials(
  adapter: OAuthAdapter,
  body: URLSearchParams
): Promise<URLSearchParams> {
  if (adapter.clientAuth === "body") {
    const { clientId, clientSecret } = await adapter.credentials();
    body.set("client_id", clientId);
    body.set("client_secret", clientSecret);
  } else {
    // Several providers want client_id in the body even when the secret goes
    // in the Basic header. Harmless where it is ignored.
    body.set("client_id", (await adapter.credentials()).clientId);
  }
  return body;
}


/**
 * Fetch with a short retry on NETWORK-level failures only.
 *
 * A dropped connection, a DNS hiccup or an IPv6 path that briefly blackholes
 * surfaces as `TypeError: fetch failed` - the request never reached the
 * provider, so retrying is safe and usually succeeds immediately.
 *
 * What is deliberately NOT retried is an HTTP error response. If the provider
 * answered at all - 400, 401, 429 - the authorization code has been seen and
 * is now spent; replaying it would just earn an invalid_grant and mask the
 * real reason. Only a rejected promise, meaning no answer at all, is retried.
 *
 * Without this, one blip during the token exchange forces the user back
 * through the entire consent screen, because authorization codes are
 * single-use.
 */
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 3
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fetch(url, init);
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      // 250ms, 500ms. Short: a user is waiting on a redirect.
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }

  throw new OAuthProviderError(
    `Could not reach the provider: ${
      lastError instanceof Error ? lastError.message : "network error"
    }`,
    0,
    "network_error"
  );
}

async function postToTokenEndpoint(
  adapter: OAuthAdapter,
  body: URLSearchParams
): Promise<unknown> {
  const response = await fetchWithRetry(adapter.tokenUrl, {
    method: "POST",
    headers: await buildTokenHeaders(adapter),
    body,
    // Token responses must never be cached anywhere.
    cache: "no-store",
  });

  const text = await response.text();

  if (!response.ok) {
    // Parse the provider's error code when present. `invalid_grant` is the
    // important one: it means the code or refresh token is expired, already
    // used, or revoked - and it is how we detect a revoked connection.
    let code: string | null = null;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      code = parsed.error ?? null;
    } catch {
      /* provider returned non-JSON; keep code null */
    }
    throw new OAuthProviderError(
      `${adapter.id} token endpoint returned ${response.status}`,
      response.status,
      code
    );
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new OAuthProviderError(
      `${adapter.id} token endpoint returned a non-JSON body`,
      response.status
    );
  }
}

/**
 * Exchange an authorization code for tokens.
 *
 * `redirectUri` must be byte-identical to the one used in the authorize step.
 * Providers compare it exactly and reject a mismatch - this is a deliberate
 * anti-forgery check in the spec, and a very common source of confusing 400s.
 */
export async function exchangeCode(input: {
  adapter: OAuthAdapter;
  code: string;
  redirectUri: string;
  codeVerifier: string | null;
  requestedScopes: string[];
}): Promise<TokenSet> {
  const { adapter, code, redirectUri, codeVerifier, requestedScopes } = input;

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });

  if (adapter.pkce === "required") {
    if (!codeVerifier) {
      throw new Error(`${adapter.id} requires PKCE but no verifier was stored.`);
    }
    body.set("code_verifier", codeVerifier);
  }

  await withBodyCredentials(adapter, body);

  const json = await postToTokenEndpoint(adapter, body);
  const tokens = adapter.parseTokenResponse(json, requestedScopes);

  // Instagram needs a second call to upgrade a short-lived token.
  return adapter.postExchange ? adapter.postExchange(tokens) : tokens;
}

/* -------------------------------------------------------------------------
 * Step 4: refresh, to avoid asking the user again
 * ---------------------------------------------------------------------- */

/**
 * Trade a refresh token for a new access token.
 *
 * Careful: some providers (X especially) ROTATE the refresh token - the
 * response contains a new one and the old one stops working immediately. If
 * two requests refresh at once, one of them persists a dead token and the
 * connection breaks permanently. That is why callers must hold a single-flight
 * lock around this, and why we fall back to the old refresh token only when
 * the provider did not send a new one.
 */
export async function refreshTokens(input: {
  adapter: OAuthAdapter;
  refreshToken: string;
  requestedScopes: string[];
}): Promise<TokenSet> {
  const { adapter, refreshToken, requestedScopes } = input;

  if (adapter.refresh === "none") {
    throw new OAuthProviderError(
      `${adapter.id} does not issue refresh tokens to this app; the user must re-authorize.`,
      400,
      "unsupported_grant_type"
    );
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  await withBodyCredentials(adapter, body);

  const json = await postToTokenEndpoint(adapter, body);
  const next = adapter.parseTokenResponse(json, requestedScopes);

  return {
    ...next,
    refreshToken: next.refreshToken ?? refreshToken,
  };
}

/* -------------------------------------------------------------------------
 * Shared helpers for adapters
 * ---------------------------------------------------------------------- */

/** Turn the provider's relative `expires_in` (seconds) into an absolute time. */
export function expiresInToDate(expiresIn: unknown): Date | null {
  if (typeof expiresIn !== "number" || !Number.isFinite(expiresIn)) return null;
  return new Date(Date.now() + expiresIn * 1000);
}

/** Read an env var or throw a config error that names it but not its value. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new OAuthConfigError(name);
  }
  return value;
}

/**
 * Read a credential from the environment or the encrypted settings store.
 *
 * Throws OAuthConfigError naming the MISSING SETTING but never its value, so
 * a misconfiguration is diagnosable from logs without leaking anything.
 */
export async function requireSetting(name: SettingKey): Promise<string> {
  const value = await getSetting(name);
  if (!value) {
    throw new OAuthConfigError(name);
  }
  return value;
}

/** Authenticated GET against a provider API, used by fetchIdentity. */
export async function providerGet(
  adapter: OAuthAdapter,
  url: string,
  accessToken: string
): Promise<unknown> {
  const response = await fetchWithRetry(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      "User-Agent": process.env.OAUTH_USER_AGENT ?? "fedlabs-unify/0.1",
      ...adapter.headers?.(),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    // Include the provider's own explanation. A bare status is not actionable:
    // X returns 403 both for a missing scope and for an app that lacks the
    // required access tier, and only the body distinguishes them. Truncated,
    // and safe to log - this is an error payload, never the token.
    let detail = "";
    try {
      detail = (await response.text()).slice(0, 400);
    } catch {
      // Body already consumed or unreadable; the status alone will have to do.
    }
    throw new OAuthProviderError(
      `${adapter.id} identity request returned ${response.status}${
        detail ? `: ${detail}` : ""
      }`,
      response.status
    );
  }

  return (await response.json()) as unknown;
}
