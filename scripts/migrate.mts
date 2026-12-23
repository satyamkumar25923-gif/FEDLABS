/**
 * Applies db/migrations/*.sql in filename order, exactly once each.
 *
 * Deliberately small rather than a migration framework: the point of this
 * project is that you can read it and see exactly what the database is doing.
 *
 * Run: npm run db:migrate
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const client = new Client({
  connectionString,
  ssl: /localhost|127\.0\.0\.1/.test(connectionString)
    ? undefined
    : { rejectUnauthorized: true },
});
await client.connect();

const dir = path.join(process.cwd(), "db", "migrations");

await client.query(`
  create table if not exists schema_migrations (
    filename   text primary key,
    applied_at timestamptz not null default now()
  )
`);

const { rows } = await client.query<{ filename: string }>(
  "select filename from schema_migrations"
);
const applied = new Set(rows.map((r) => r.filename));

const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

let count = 0;
for (const file of files) {
  if (applied.has(file)) {
    console.log(`  skip   ${file}`);
    continue;
  }

  const body = await readFile(path.join(dir, file), "utf8");
  console.log(`  apply  ${file}`);

  // One transaction per migration: a half-applied schema change is the worst
  // possible outcome, so either the whole file lands or none of it does.
  try {
    await client.query("begin");
    await client.query(body);
    await client.query(
      "insert into schema_migrations (filename) values ($1)",
      [file]
    );
    await client.query("commit");
    count++;
  } catch (error) {
    await client.query("rollback");
    console.error(`  FAILED ${file}`);
    throw error;
  }
}

// Seed the single local user that owns connections until real sign-in exists.
const userId = process.env.LOCAL_USER_ID;
if (userId) {
  await client.query(
    `insert into users (id, email, display_name)
     values ($1, $2, $3)
     on conflict (id) do nothing`,
    [
      userId,
      process.env.LOCAL_USER_EMAIL ?? "local@example.com",
      process.env.LOCAL_USER_NAME ?? "You",
    ]
  );
  console.log("  seed   local user ok");
} else {
  console.warn("  warn   LOCAL_USER_ID not set, skipped seeding the user");
}

await client.end();
console.log(`\n${count} migration(s) applied, ${files.length} file(s) total.\n`);
