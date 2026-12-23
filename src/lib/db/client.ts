import "server-only";

import { Pool, type QueryResultRow } from "pg";

/**
 * Postgres access.
 *
 * The standard `pg` driver, deliberately: it speaks plain Postgres, so the
 * same code runs against a local container during development and against a
 * managed Postgres (Neon, Supabase, RDS) in production with nothing but a
 * different DATABASE_URL.
 *
 * Every query goes through the `sql` tagged template below, which sends
 * values as bound parameters ($1, $2, ...) separately from the SQL text.
 * That is what makes SQL injection impossible here: an interpolated value can
 * never become SQL syntax. Never build a query by concatenating strings.
 */

let pool: Pool | null = null;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set.");
    this.name = "DatabaseNotConfiguredError";
  }
}

function getPool(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new DatabaseNotConfiguredError();

  pool = new Pool({
    connectionString,
    // Managed Postgres requires TLS; a local container has no certificate.
    ssl: /localhost|127\.0\.0\.1/.test(connectionString)
      ? undefined
      : { rejectUnauthorized: true },
    // Serverless functions are short-lived and may run many at once, so keep
    // each instance's pool small and let idle connections go.
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

  return pool;
}

/**
 * Tagged template that turns interpolations into bound parameters.
 *
 *   sql()`select * from users where id = ${id}`
 *     -> text:   "select * from users where id = $1"
 *        values: [id]
 *
 * The value never touches the SQL string, so there is nothing to escape and
 * nothing to get wrong.
 */
export function sql() {
  return async <T extends QueryResultRow = QueryResultRow>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<T[]> => {
    const text = strings.reduce(
      (acc, part, i) => acc + part + (i < values.length ? `$${i + 1}` : ""),
      ""
    );
    const result = await getPool().query<T>(text, values);
    return result.rows;
  };
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
