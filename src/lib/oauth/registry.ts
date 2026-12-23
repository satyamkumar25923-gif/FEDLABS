import "server-only";

import type { PlatformId } from "@/types/connections";
import { facebookAdapter } from "./adapters/facebook";
import { googleAdapter } from "./adapters/google";
import { instagramAdapter } from "./adapters/instagram";
import { linkedinAdapter } from "./adapters/linkedin";
import { redditAdapter } from "./adapters/reddit";
import { xAdapter } from "./adapters/x";
import type { OAuthAdapter } from "./types";

/**
 * The one place that maps a platform id to its OAuth behaviour.
 *
 * ADDING A PLATFORM (e.g. YouTube) touches exactly four things:
 *   1. a new file in ./adapters/
 *   2. one line in this object
 *   3. the PlatformId union in src/types/connections.ts
 *   4. the brand mark in src/components/connections/PlatformLogo.tsx
 *   plus its entry in src/lib/connections/platforms.ts (scopes and copy)
 *
 * If a new platform ever needs a change to a ROUTE HANDLER, the abstraction
 * has leaked and should be fixed before the platform is added.
 *
 * Platforms not listed here are simply not connectable yet. The route handlers
 * 404 on an unknown platform rather than guessing - which also means a user
 * cannot probe for half-finished integrations.
 */
const ADAPTERS: Partial<Record<PlatformId, OAuthAdapter>> = {
  youtube: googleAdapter,
  facebook: facebookAdapter,
  reddit: redditAdapter,
  x: xAdapter,
  linkedin: linkedinAdapter,
  instagram: instagramAdapter,
};

/**
 * Resolve an untrusted string from the URL into an adapter.
 *
 * Takes `unknown` on purpose: the value comes from a dynamic route segment, so
 * it is user input. Returning null (rather than throwing) lets the caller
 * answer with a clean 404.
 */
export function getAdapter(platform: unknown): OAuthAdapter | null {
  if (typeof platform !== "string") return null;
  return ADAPTERS[platform as PlatformId] ?? null;
}

/** Platforms that can actually be connected right now. */
export function connectablePlatforms(): PlatformId[] {
  return Object.keys(ADAPTERS) as PlatformId[];
}

export function isConnectable(platform: unknown): platform is PlatformId {
  return getAdapter(platform) !== null;
}
