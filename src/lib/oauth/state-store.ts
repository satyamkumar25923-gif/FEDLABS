import "server-only";

import type { PlatformId } from "@/types/connections";
import { sql } from "@/lib/db/client";

/** How long an authorization may stay in flight. */
const TTL_MINUTES = 10;

export type OAuthState = {
  state: string;
  user_id: string;
  platform: PlatformId;
  code_verifier: string | null;
  requested_scopes: string[];
  redirect_uri: string;
  return_path: string;
  mode: "connect" | "reconnect";
  reconnect_connection_id: string | null;
};

export async function saveState(input: {
  state: string;
  userId: string;
  platform: PlatformId;
  codeVerifier: string | null;
  requestedScopes: string[];
  redirectUri: string;
  returnPath: string;
  mode: "connect" | "reconnect";
  reconnectConnectionId: string | null;
}): Promise<void> {
  await sql()`
    insert into oauth_states (
      state, user_id, platform, code_verifier, requested_scopes,
      redirect_uri, return_path, mode, reconnect_connection_id, expires_at
    ) values (
      ${input.state}, ${input.userId}, ${input.platform},
      ${input.codeVerifier}, ${input.requestedScopes},
      ${input.redirectUri}, ${input.returnPath}, ${input.mode},
      ${input.reconnectConnectionId},
      now() + make_interval(mins => ${TTL_MINUTES})
    )
  `;
}

/**
 * Redeem a state exactly once.
 *
 * The whole check is ONE statement. A read-then-write would let two
 * simultaneous callbacks both see an unconsumed row and both succeed; here
 * the database decides, and the loser gets zero rows.
 *
 * Zero rows means: never issued, already used, or expired. We deliberately do
 * not distinguish them to the caller - all three are "this link is no longer
 * valid", and saying which would help someone probing.
 */
export async function consumeState(state: string): Promise<OAuthState | null> {
  const rows = (await sql()`
    update oauth_states
       set consumed_at = now()
     where state = ${state}
       and consumed_at is null
       and expires_at > now()
    returning state, user_id, platform, code_verifier, requested_scopes,
              redirect_uri, return_path, mode, reconnect_connection_id
  `) as OAuthState[];
  return rows[0] ?? null;
}

/** Housekeeping, so abandoned authorizations cannot accumulate forever. */
export async function sweepExpiredStates(): Promise<void> {
  await sql()`
    delete from oauth_states where expires_at < now() - make_interval(days => 1)
  `;
}
