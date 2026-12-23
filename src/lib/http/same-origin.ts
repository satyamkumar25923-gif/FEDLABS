import "server-only";

import type { NextRequest } from "next/server";

/**
 * Rejects cross-site requests to state-changing endpoints.
 *
 * There is no login yet, so there is no session to bind a CSRF token to. This
 * is the mitigation until there is: a browser always sends `Origin` on
 * state-changing requests, and `Sec-Fetch-Site` on every request in modern
 * browsers. Without this, any page on the internet could script a request
 * that disconnects the user's accounts, because the browser attaches whatever
 * credentials this origin has.
 *
 * Checked against the configured base URL, never the Host header - a
 * Host-derived origin is trivially spoofed and would defeat the whole check.
 */
export function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  // "none" is a user-typed URL or bookmark; "same-origin" is our own page.
  if (site && site !== "same-origin" && site !== "none") return false;

  const origin = request.headers.get("origin");
  if (!origin) {
    // No Origin at all: allowed only when Sec-Fetch-Site vouched for it, so a
    // client cannot bypass the check by simply omitting the header.
    return site === "same-origin" || site === "none";
  }

  const allowed = new Set<string>();
  const configured = process.env.OAUTH_REDIRECT_BASE_URL;
  if (configured) {
    try {
      allowed.add(new URL(configured).origin);
    } catch {
      /* malformed config: nothing added, so the check fails closed */
    }
  }

  return allowed.has(origin);
}
