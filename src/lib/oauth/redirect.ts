import "server-only";

import type { PlatformId } from "@/types/connections";

export const DEFAULT_RETURN_PATH = "/dashboard/connections";

/**
 * Build the redirect_uri for a platform.
 *
 * Taken from configuration, NEVER from the request's Host header. A
 * Host-derived redirect_uri is an open door: an attacker who can set Host
 * steers the authorization code to a server they control. It also breaks on
 * Vercel, where per-deployment hostnames change on every push while the
 * provider expects one registered string.
 */
export function buildRedirectUri(platform: PlatformId): string {
  const base = process.env.OAUTH_REDIRECT_BASE_URL;
  if (!base) {
    throw new Error("OAUTH_REDIRECT_BASE_URL is not set.");
  }
  return `${base.replace(/\/+$/, "")}/api/oauth/${platform}/callback`;
}

/**
 * Only allow returning to a path on this site.
 *
 * Without this check, `?return=https://evil.example` turns our callback into
 * an open redirect that lends our domain's credibility to a phishing page.
 * Rejecting "//" matters: browsers read "//evil.com" as protocol-relative,
 * so a single leading-slash test alone is not enough.
 */
export function safeReturnPath(raw: string | null): string {
  if (!raw) return DEFAULT_RETURN_PATH;
  if (!raw.startsWith("/")) return DEFAULT_RETURN_PATH;
  if (raw.startsWith("//")) return DEFAULT_RETURN_PATH;
  if (raw.includes("\\")) return DEFAULT_RETURN_PATH;
  return raw;
}

/** Append a result code the dashboard can turn into a banner. */
export function resultUrl(
  returnPath: string,
  code: string,
  platform: PlatformId
): string {
  const separator = returnPath.includes("?") ? "&" : "?";
  return `${returnPath}${separator}connect=${encodeURIComponent(code)}&platform=${encodeURIComponent(platform)}`;
}
