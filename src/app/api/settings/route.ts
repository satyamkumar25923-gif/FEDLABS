import { NextResponse, type NextRequest } from "next/server";

import { isDatabaseConfigured } from "@/lib/db/client";
import { isSameOrigin } from "@/lib/http/same-origin";
import {
  describeSettings,
  isSettingKey,
  putSetting,
} from "@/lib/settings/store";

export const dynamic = "force-dynamic";

/**
 * Settings status.
 *
 * Returns ONLY whether each setting is configured and where it came from.
 * There is deliberately no way to read a stored secret back - not in full,
 * not masked, not the last four characters. A masked preview still leaks
 * length and prefix, and a reveal endpoint is one XSS away from handing over
 * every credential the app holds.
 */
export async function GET() {
  return NextResponse.json(
    {
      settings: await describeSettings(),
      databaseReady: isDatabaseConfigured(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/** Save settings. Body: { "KEY": "value", ... }. An empty value clears one. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Storage is not configured, so settings cannot be saved." },
      { status: 409 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Expected an object." }, { status: 400 });
  }

  const entries = Object.entries(body as Record<string, unknown>);

  // Validate everything BEFORE writing anything, so a bad key cannot leave a
  // half-applied set of credentials behind.
  for (const [key, value] of entries) {
    if (!isSettingKey(key)) {
      return NextResponse.json(
        { error: `Unknown setting: ${key}` },
        { status: 400 }
      );
    }
    if (typeof value !== "string") {
      return NextResponse.json(
        { error: `Value for ${key} must be a string.` },
        { status: 400 }
      );
    }
    if (value.length > 4096) {
      return NextResponse.json(
        { error: `Value for ${key} is too long.` },
        { status: 400 }
      );
    }
  }

  try {
    for (const [key, value] of entries) {
      if (!isSettingKey(key) || typeof value !== "string") continue;
      await putSetting(key, value);
    }
  } catch (error) {
    // Never echo the body - it contains secrets.
    console.error("[api:settings] write failed", error);
    return NextResponse.json(
      { error: "Could not save settings." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { ok: true, settings: await describeSettings() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
