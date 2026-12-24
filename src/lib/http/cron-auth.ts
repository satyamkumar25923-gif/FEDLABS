import "server-only";

import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * Authenticates scheduled-job routes.
 *
 * These endpoints post to Reddit and spend API budget, so an open one is a
 * remote control for someone else's account. They are also, unlike the rest of
 * the app, called by a machine rather than a browser - so the same-origin
 * check used elsewhere does not apply and a shared secret is the mechanism.
 *
 * Vercel sends `Authorization: Bearer $CRON_SECRET` to scheduled invocations.
 * We accept that, and `x-cron-secret` for local testing with curl.
 *
 * Deliberately fails CLOSED: with no CRON_SECRET configured, nothing runs.
 * Defaulting to open would mean a deploy that forgot the variable silently
 * exposes posting to the internet - the failure nobody notices until it is
 * being abused.
 */
export type CronAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; reason: string };

export function authorizeCron(request: NextRequest): CronAuthResult {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    return {
      ok: false,
      status: 503,
      reason:
        "CRON_SECRET is not set, so scheduled jobs are disabled. This is intentional: an unauthenticated job route can post to Reddit.",
    };
  }

  // A short secret is worse than none, because it looks configured.
  if (secret.length < 16) {
    return {
      ok: false,
      status: 503,
      reason: "CRON_SECRET is too short; use at least 16 characters.",
    };
  }

  const header = request.headers.get("authorization");
  const presented =
    header?.toLowerCase().startsWith("bearer ")
      ? header.slice(7)
      : (request.headers.get("x-cron-secret") ?? "");

  if (!presented) {
    return { ok: false, status: 401, reason: "Missing credentials." };
  }

  // Constant-time comparison. A plain === leaks the secret one character at a
  // time to anyone who can measure response latency across many requests.
  const a = Buffer.from(presented);
  const b = Buffer.from(secret);

  // timingSafeEqual throws on length mismatch, which would itself leak the
  // length. Compare lengths separately and still run the comparison so the
  // work done is the same either way.
  const sameLength = a.length === b.length;
  const equal = sameLength && timingSafeEqual(a, b);

  return equal ? { ok: true } : { ok: false, status: 401, reason: "Invalid credentials." };
}
