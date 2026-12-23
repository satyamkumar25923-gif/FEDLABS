import "server-only";

import { randomUUID } from "node:crypto";

import type {
  AccountType,
  Connection,
  ConnectionStatus,
  PlatformId,
} from "@/types/connections";
import { decryptSecret, encryptSecret, tokenAad } from "@/lib/crypto/secret-box";
import { sql } from "@/lib/db/client";
import type { ProviderIdentity, TokenSet } from "@/lib/oauth/types";

/**
 * The only module that touches token ciphertext.
 *
 * ConnectionRow has the *_enc columns. Connection does not. `toConnection` is
 * the single bridge between them, so a token cannot reach an API response by
 * accident - there is exactly one place to audit.
 */
type ConnectionRow = {
  id: string;
  user_id: string;
  platform: PlatformId;
  provider_account_id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  account_type: AccountType;
  is_primary: boolean;
  status: ConnectionStatus;
  status_detail: string | null;
  granted_scopes: string[];
  access_token_enc: string;
  refresh_token_enc: string | null;
  token_type: string;
  access_token_expires_at: string | null;
  refresh_token_expires_at: string | null;
  rate_limit_reset_at: string | null;
  connected_at: string;
  last_synced_at: string | null;
  updated_at: string;
};

/** Strips every secret. The only way a row becomes client-visible data. */
function toConnection(row: ConnectionRow): Connection {
  return {
    id: row.id,
    platform: row.platform,
    handle: row.handle,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    accountType: row.account_type,
    ownedBy: "You",
    isPrimary: row.is_primary,
    status: row.status,
    grantedScopes: row.granted_scopes,
    connectedAt: row.connected_at,
    lastSyncedAt: row.last_synced_at,
    tokenExpiresAt: row.access_token_expires_at,
    canAutoRenew: row.refresh_token_enc !== null,
    rateLimitResetAt: row.rate_limit_reset_at,
    statusDetail: row.status_detail,
  };
}

export async function listConnections(userId: string): Promise<Connection[]> {
  const rows = (await sql()`
    select * from connections
    where user_id = ${userId}
    order by platform asc, is_primary desc, connected_at desc
  `) as ConnectionRow[];
  return rows.map(toConnection);
}

export async function getConnection(
  userId: string,
  connectionId: string
): Promise<Connection | null> {
  const rows = (await sql()`
    select * from connections
    where user_id = ${userId} and id = ${connectionId}
  `) as ConnectionRow[];
  return rows[0] ? toConnection(rows[0]) : null;
}

/**
 * Insert or update the connection for a provider account.
 *
 * The id is resolved BEFORE encrypting, because the AAD binds each ciphertext
 * to its row id - see src/lib/crypto/secret-box.ts. Reusing the existing id on
 * update is what keeps previously stored tokens decryptable.
 */
export async function upsertConnection(input: {
  userId: string;
  platform: PlatformId;
  identity: ProviderIdentity;
  tokens: TokenSet;
  status: ConnectionStatus;
  statusDetail: string | null;
}): Promise<Connection> {
  const { userId, platform, identity, tokens, status, statusDetail } = input;
  const db = sql();

  const existing = (await db`
    select id from connections
    where user_id = ${userId}
      and platform = ${platform}
      and provider_account_id = ${identity.providerAccountId}
  `) as { id: string }[];

  const id = existing[0]?.id ?? randomUUID();

  const accessEnc = encryptSecret(
    tokens.accessToken,
    tokenAad(id, "access_token")
  );
  const refreshEnc = tokens.refreshToken
    ? encryptSecret(tokens.refreshToken, tokenAad(id, "refresh_token"))
    : null;

  // First account on a platform becomes primary; later ones do not, so the
  // partial unique index is never violated.
  const anyOnPlatform = (await db`
    select 1 from connections
    where user_id = ${userId} and platform = ${platform}
    limit 1
  `) as unknown[];
  const isPrimary = existing[0] ? undefined : anyOnPlatform.length === 0;

  const rows = (await db`
    insert into connections (
      id, user_id, platform, provider_account_id,
      handle, display_name, avatar_url, account_type,
      is_primary, status, status_detail, granted_scopes,
      access_token_enc, refresh_token_enc, token_type,
      access_token_expires_at, refresh_token_expires_at,
      last_synced_at, updated_at
    ) values (
      ${id}, ${userId}, ${platform}, ${identity.providerAccountId},
      ${identity.handle}, ${identity.displayName}, ${identity.avatarUrl},
      ${identity.accountType},
      ${isPrimary ?? false}, ${status}, ${statusDetail}, ${tokens.scopes},
      ${accessEnc}, ${refreshEnc}, ${tokens.tokenType},
      ${tokens.expiresAt?.toISOString() ?? null},
      ${tokens.refreshTokenExpiresAt?.toISOString() ?? null},
      now(), now()
    )
    on conflict (user_id, platform, provider_account_id) do update set
      handle = excluded.handle,
      display_name = excluded.display_name,
      avatar_url = excluded.avatar_url,
      account_type = excluded.account_type,
      status = excluded.status,
      status_detail = excluded.status_detail,
      granted_scopes = excluded.granted_scopes,
      access_token_enc = excluded.access_token_enc,
      -- Keep the stored refresh token when the provider did not return a new
      -- one. Overwriting it with null is how connections silently die.
      refresh_token_enc = coalesce(excluded.refresh_token_enc, connections.refresh_token_enc),
      token_type = excluded.token_type,
      access_token_expires_at = excluded.access_token_expires_at,
      refresh_token_expires_at = excluded.refresh_token_expires_at,
      last_synced_at = now(),
      last_error_at = null,
      updated_at = now()
    returning *
  `) as ConnectionRow[];

  return toConnection(rows[0]);
}

/** Decrypt the stored access token. Server-side callers only. */
export async function readAccessToken(
  userId: string,
  connectionId: string
): Promise<string | null> {
  const rows = (await sql()`
    select id, access_token_enc from connections
    where user_id = ${userId} and id = ${connectionId}
  `) as { id: string; access_token_enc: string }[];
  if (!rows[0]) return null;
  return decryptSecret(rows[0].access_token_enc, tokenAad(rows[0].id, "access_token"));
}

export async function deleteConnection(
  userId: string,
  connectionId: string
): Promise<{ platform: PlatformId; wasPrimary: boolean } | null> {
  const rows = (await sql()`
    delete from connections
    where user_id = ${userId} and id = ${connectionId}
    returning platform, is_primary
  `) as { platform: PlatformId; is_primary: boolean }[];

  if (!rows[0]) return null;

  // Promote another account so the platform is not left without a primary.
  if (rows[0].is_primary) {
    await sql()`
      update connections set is_primary = true, updated_at = now()
      where id = (
        select id from connections
        where user_id = ${userId} and platform = ${rows[0].platform}
        order by connected_at desc
        limit 1
      )
    `;
  }

  return { platform: rows[0].platform, wasPrimary: rows[0].is_primary };
}

export async function setPrimaryConnection(
  userId: string,
  connectionId: string
): Promise<boolean> {
  const target = (await sql()`
    select platform from connections
    where user_id = ${userId} and id = ${connectionId}
  `) as { platform: PlatformId }[];
  if (!target[0]) return false;

  // Clear first, then set: the partial unique index forbids two primaries on
  // a platform even momentarily.
  await sql()`
    update connections set is_primary = false, updated_at = now()
    where user_id = ${userId} and platform = ${target[0].platform} and is_primary
  `;
  await sql()`
    update connections set is_primary = true, updated_at = now()
    where user_id = ${userId} and id = ${connectionId}
  `;
  return true;
}
