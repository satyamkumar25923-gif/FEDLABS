-- Multi-Platform Connect: initial schema.
--
-- Design notes that matter:
--   * Every table carries user_id even though there is one user today. That is
--     what makes adding real sign-in an additive change rather than a rewrite.
--   * `platform` is plain text with NO check constraint, so adding YouTube is
--     a registry edit rather than a migration. Validation lives in
--     src/lib/oauth/registry.ts.
--   * Tokens are stored ONLY as ciphertext, in the format produced by
--     src/lib/crypto/secret-box.ts: v<n>.<iv>.<tag>.<ciphertext>.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
create table if not exists users (
  id           uuid primary key,
  email        text not null unique,
  display_name text not null,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- connections: one row per authorized provider account
-- ---------------------------------------------------------------------------
create table if not exists connections (
  id                        uuid primary key,
  user_id                   uuid not null references users(id) on delete cascade,

  platform                  text not null,
  -- The provider's own stable id. NOT the handle: people rename themselves,
  -- ids do not. This is half of the upsert key.
  provider_account_id       text not null,

  handle                    text not null,
  display_name              text not null,
  avatar_url                text,
  account_type              text not null default 'personal',

  is_primary                boolean not null default false,
  status                    text not null default 'connected',
  status_detail             text,

  -- Exactly what the provider granted, which may be less than we requested.
  granted_scopes            text[] not null default '{}',

  -- Ciphertext only. Never a plaintext token, in any environment.
  access_token_enc          text not null,
  refresh_token_enc         text,
  token_type                text not null default 'bearer',

  access_token_expires_at   timestamptz,   -- null = provider issues no expiry
  refresh_token_expires_at  timestamptz,

  -- Single-flight guard. X rotates refresh tokens and kills the old one on
  -- use, so two concurrent refreshes permanently brick a connection.
  refresh_lock_until        timestamptz,

  rate_limit_reset_at       timestamptz,

  connected_at              timestamptz not null default now(),
  last_synced_at            timestamptz,
  last_refresh_at           timestamptz,
  last_error_at             timestamptz,
  updated_at                timestamptz not null default now(),

  -- THE most important constraint here: re-authorizing the same provider
  -- account updates the existing row instead of creating a duplicate card.
  constraint connections_account_unique
    unique (user_id, platform, provider_account_id)
);

-- Exactly one primary per platform, enforced by the database rather than by
-- application code that can be bypassed or race.
create unique index if not exists connections_one_primary
  on connections (user_id, platform)
  where is_primary;

create index if not exists connections_user_platform
  on connections (user_id, platform);

-- Supports the later "refresh everything about to expire" sweep.
create index if not exists connections_expiring
  on connections (access_token_expires_at)
  where status = 'connected';

-- ---------------------------------------------------------------------------
-- oauth_states: one row per in-flight authorization
-- ---------------------------------------------------------------------------
create table if not exists oauth_states (
  -- The state value IS the primary key, so callback lookup is a PK hit and
  -- uniqueness comes for free.
  state                   text primary key,
  user_id                 uuid not null references users(id) on delete cascade,
  platform                text not null,

  -- The PKCE secret. Stored server-side only; it must never reach the browser,
  -- because that is the entire point of PKCE.
  code_verifier           text,

  requested_scopes        text[] not null default '{}',
  -- Stored so the token exchange can replay the EXACT same string. Providers
  -- compare redirect_uri byte for byte.
  redirect_uri            text not null,
  return_path             text not null default '/dashboard/connections',
  mode                    text not null default 'connect',
  reconnect_connection_id uuid references connections(id) on delete set null,

  created_at              timestamptz not null default now(),
  expires_at              timestamptz not null,
  -- Set the moment the state is redeemed. Makes single-use enforceable in one
  -- atomic UPDATE ... WHERE consumed_at IS NULL RETURNING, with no race.
  consumed_at             timestamptz
);

create index if not exists oauth_states_expires_at on oauth_states (expires_at);
