import "server-only";

/**
 * Who owns the connections.
 *
 * Single-user for now, read from configuration. This one function is the
 * entire seam for real sign-in later: replace the body with a session lookup
 * and nothing else in the app changes, because every query already filters
 * by the id this returns.
 */
export function getCurrentUserId(): string {
  const id = process.env.LOCAL_USER_ID;
  if (!id) {
    throw new Error("LOCAL_USER_ID is not set. Run the migration to seed it.");
  }
  return id;
}
