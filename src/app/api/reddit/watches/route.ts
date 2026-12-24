import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUserId } from "@/lib/auth/current-user";
import { isDatabaseConfigured } from "@/lib/db/client";
import { isSameOrigin } from "@/lib/http/same-origin";
import {
  createWatch,
  deleteWatch,
  listWatches,
  setWatchEnabled,
} from "@/lib/reddit/watches";

export const dynamic = "force-dynamic";

/**
 * Manage scheduled Reddit reading.
 *
 * Reading is safe, so this is an ordinary CRUD surface - the care taken in the
 * posting queue is not needed here. Mutations still require same-origin,
 * because without a session there is no CSRF token to bind to.
 */

const createSchema = z.object({
  label: z.string().min(1).max(80),
  subreddits: z.array(z.string().min(1)).min(1).max(12),
  // Required, and not blank. A watch exists to re-ask a specific question;
  // without one it would just scrape whatever is hot, which is noise.
  topic: z.string().trim().min(2).max(120),
  intervalMinutes: z.number().int().min(15).max(10080).optional(),
});

const patchSchema = z.object({
  id: z.string().uuid(),
  enabled: z.boolean(),
});

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { watches: [], databaseReady: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const watches = await listWatches(getCurrentUserId());
    return NextResponse.json(
      { watches, databaseReady: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api:reddit:watches] list failed", error);
    return NextResponse.json({ error: "Could not load watches." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 }
    );
  }

  try {
    const watch = await createWatch(getCurrentUserId(), parsed.data);
    return NextResponse.json({ ok: true, watch }, { status: 201 });
  } catch (error) {
    // A duplicate label is the user's mistake, not a server fault - the unique
    // constraint exists so two watches cannot silently double the request rate.
    const message = error instanceof Error ? error.message : "Could not create watch.";
    const duplicate =
      message.includes("reddit_watches_user_id_label_key") ||
      message.includes("reddit_watches_no_dupe_question");

    if (!duplicate) console.error("[api:reddit:watches] create failed", error);

    return NextResponse.json(
      {
        error: duplicate
          ? "You already watch that topic in those communities."
          : message,
      },
      { status: duplicate ? 409 : 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const updated = await setWatchEnabled(
    getCurrentUserId(),
    parsed.data.id,
    parsed.data.enabled
  );

  return updated
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Watch not found." }, { status: 404 });
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-site request." }, { status: 403 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id." }, { status: 400 });
  }

  const deleted = await deleteWatch(getCurrentUserId(), id);
  return deleted
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Watch not found." }, { status: 404 });
}
