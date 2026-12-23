-- Application-level settings, including provider client secrets and the
-- Gemini API key.
--
-- Values are stored ENCRYPTED with the same AES-256-GCM box used for OAuth
-- tokens. The encryption key itself stays in the environment
-- (TOKEN_ENC_KEY_V1) and is never written here, so a dump of this table is
-- useless on its own - which is the entire point of letting these be set from
-- a browser form rather than demanding a redeploy.
--
-- There is deliberately no column for a plaintext copy, and no "last four
-- characters" convenience column: a secret is either set or not set, and the
-- UI shows only that.

create table if not exists app_settings (
  key         text primary key,
  value_enc   text        not null,
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

comment on table app_settings is
  'Encrypted application settings. Values are AES-256-GCM ciphertext, AAD-bound to their key.';
