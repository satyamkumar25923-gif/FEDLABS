import "server-only";

import type { PlatformId } from "@/types/connections";
import { decryptSecret, encryptSecret, tokenAad } from "@/lib/crypto/secret-box";
import { sql } from "@/lib/db/client";
import { refreshTokens } from "@/lib/oauth/flow";
import { getAdapter } from "@/lib/oauth/registry";
import { OAuthProviderError } from "@/lib/oauth/types";

/**
 * Hands out a usable access token, refreshing it first if it is about to
 * expire. Everything that calls a platform API goes through here.
 *
 * Why a skew: a token that expires in 10 seconds will expire mid-request. We
 * treat anything inside the window as already expired and refresh up front,
 * which turns a random intermittent 401 into a deterministic refresh.
 */
const EXPIRY_SKEW_MS = 5 * 60 * 1000;

/** How long a refresh may hold the lock before another worker may retry. */
const REFRESH_LOCK_MS = 30 * 1000;

export class ConnectionNeedsReauthError extends Error {
  constructor(
    public readonly connectionId: string,
    message: string
  ) {
    super(message);
    this.name = "ConnectionNeedsReauthError";
  }
}

type SecretRow = {
  id: string;
  platform: PlatformId;
  access_token_enc: string;
  refresh_token_enc: string | null;
  granted_scopes: string[];
  access_token_expires_at: string | null;
  refresh_lock_until: string | null;
};

export async function getUsableAccessToken(
  userId: string,
  connectionId: string
): Promise<string> {
  const rows = (await sql()`
    select id, platform, access_token_enc, refresh_token_enc, granted_scopes,
           access_token_expires_at, refresh_lock_until
      from connections
     where user_id = ${userId} and id = ${connectionId}
  `) as SecretRow[];

  const row = rows[0];
  if (!row) throw new Error("Connection not found.");

  const expiresAt = row.access_token_expires_at
    ? new Date(row.access_token_expires_at).getTime()
    : null;
  const stillValid = expiresAt === null || expiresAt - Date.now() > EXPIRY_SKEW_MS;

  if (stillValid) {
    return decryptSecret(row.access_token_enc, tokenAad(row.id, "access_token"));
  }

  if (!row.refresh_token_enc) {
    // LinkedIn is the real-world case: no refresh token for most apps, so the
    // only honest answer is to ask the user to authorize again.
    await markStatus(row.id, "expired", "Access expired and this platform cannot refresh. Reconnect to continue.");
    throw new ConnectionNeedsReauthError(
      row.id,
      "This connection expired and cannot be refreshed automatically."
    );
  }

  const adapter = getAdapter(row.platform);
  if (!adapter) throw new Error(`No adapter for ${row.platform}.`);

  /**
   * Single-flight lock.
   *
   * Some providers (X notably) ROTATE the refresh token: the response carries a
   * new one and the old one dies immediately. Two concurrent refreshes mean one
   * of them stores a token the provider has already invalidated, and the
   * connection is permanently broken with no way back but re-authorizing.
   *
   * This claims the lock in a single conditional UPDATE. Exactly one caller
   * gets a row back; the others wait and re-read.
   */
  const claimed = (await sql()`
    update connections
       set refresh_lock_until = now() + make_interval(secs => ${REFRESH_LOCK_MS / 1000})
     where id = ${row.id}
       and (refresh_lock_until is null or refresh_lock_until < now())
    returning id
  `) as { id: string }[];

  if (claimed.length === 0) {
    // Someone else is refreshing. Wait for them, then use what they stored.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return getUsableAccessToken(userId, connectionId);
  }

  try {
    const refreshToken = decryptSecret(
      row.refresh_token_enc,
      tokenAad(row.id, "refresh_token")
    );

    const next = await refreshTokens({
      adapter,
      refreshToken,
      requestedScopes: row.granted_scopes,
    });

    const accessEnc = encryptSecret(
      next.accessToken,
      tokenAad(row.id, "access_token")
    );
    // refreshTokens() already falls back to the old token when the provider
    // sent no new one, so this is never null here for a refreshable provider.
    const refreshEnc = next.refreshToken
      ? encryptSecret(next.refreshToken, tokenAad(row.id, "refresh_token"))
      : row.refresh_token_enc;

    await sql()`
      update connections
         set access_token_enc = ${accessEnc},
             refresh_token_enc = ${refreshEnc},
             access_token_expires_at = ${next.expiresAt?.toISOString() ?? null},
             status = 'connected',
             status_detail = null,
             last_error_at = null,
             refresh_lock_until = null,
             updated_at = now()
       where id = ${row.id}
    `;

    return next.accessToken;
  } catch (error) {
    await sql()`
      update connections set refresh_lock_until = null where id = ${row.id}
    `;

    // invalid_grant is the provider saying the refresh token is dead: revoked
    // by the user, expired, or already rotated. That is a revoked connection,
    // not a transient failure, so say so rather than retrying forever.
    if (error instanceof OAuthProviderError && error.code === "invalid_grant") {
      await markStatus(
        row.id,
        "revoked",
        "Access was revoked at the provider. Reconnect to restore it."
      );
      throw new ConnectionNeedsReauthError(row.id, "Access was revoked.");
    }

    await markStatus(row.id, "error", "Could not refresh access. Will retry.");
    throw error;
  }
}

async function markStatus(
  connectionId: string,
  status: string,
  detail: string
): Promise<void> {
  await sql()`
    update connections
       set status = ${status},
           status_detail = ${detail},
           last_error_at = now(),
           updated_at = now()
     where id = ${connectionId}
  `;
}
