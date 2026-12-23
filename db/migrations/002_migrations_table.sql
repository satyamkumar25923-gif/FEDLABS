-- Tracks which migrations have been applied, so the runner is idempotent and
-- never re-runs a file against a database that already has it.
create table if not exists schema_migrations (
  filename   text primary key,
  applied_at timestamptz not null default now()
);
