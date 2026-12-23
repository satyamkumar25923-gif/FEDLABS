import "server-only";

import type { PlatformId } from "@/types/connections";
import { PLATFORM_ORDER } from "./platforms";
import { getAdapter } from "@/lib/oauth/registry";
import { getSetting, isSettingKey } from "@/lib/settings/store";

/**
 * Honest, server-side report of what is actually wired up.
 *
 * The dashboard used to show five invented accounts, which made it impossible
 * to tell real progress from scaffolding. This replaces that with the truth:
 * for each platform, is the adapter written, are its credentials present, and
 * is the shared infrastructure configured.
 *
 * Reports only whether a variable is SET - never its value, never a prefix,
 * never a length. A readiness endpoint that leaks key material is a classic
 * own goal.
 */

export type PlatformReadiness = {
  platform: PlatformId;
  /** An OAuth adapter exists in the registry. */
  adapterReady: boolean;
  /** Both client id and secret are present in the environment. */
  credentialsReady: boolean;
  /** Env var names still missing, for the setup checklist. */
  missingEnv: string[];
  /** True only when this platform can actually start an OAuth flow. */
  connectable: boolean;
};

export type SetupReadiness = {
  /** Shared infrastructure, needed before ANY platform can connect. */
  core: {
    database: boolean;
    encryptionKey: boolean;
    redirectBaseUrl: boolean;
    localUser: boolean;
    missingEnv: string[];
  };
  platforms: PlatformReadiness[];
  /** True when at least one platform can be connected right now. */
  anyConnectable: boolean;
};

/** Env var names each platform needs. Kept beside the adapters they feed. */
const PLATFORM_ENV: Record<PlatformId, string[]> = {
  youtube: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  facebook: ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET"],
  reddit: ["REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET"],
  x: ["X_CLIENT_ID", "X_CLIENT_SECRET"],
  linkedin: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
  instagram: ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET"],
};

const CORE_ENV = {
  database: ["DATABASE_URL"],
  encryptionKey: ["TOKEN_ENC_KEY_V1"],
  redirectBaseUrl: ["OAUTH_REDIRECT_BASE_URL"],
  localUser: ["LOCAL_USER_ID"],
} as const;

/** Present means a non-empty string. An empty var is as missing as an absent one. */
function isSet(name: string): boolean {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

function missingFrom(names: readonly string[]): string[] {
  return names.filter((name) => !isSet(name));
}

/**
 * Platform credentials may come from the environment OR the encrypted
 * settings store, so readiness has to consult both - otherwise the
 * Connections page would keep saying "needs credentials" for a platform the
 * user configured from the Settings page.
 *
 * Core infrastructure stays environment-only on purpose: DATABASE_URL and
 * TOKEN_ENC_KEY_V1 cannot live in a store that needs them to be readable.
 */
async function missingCredentials(names: readonly string[]): Promise<string[]> {
  const missing: string[] = [];
  for (const name of names) {
    if (isSet(name)) continue;
    const stored = isSettingKey(name) ? await getSetting(name) : null;
    if (!stored) missing.push(name);
  }
  return missing;
}

export async function getSetupReadiness(): Promise<SetupReadiness> {
  const coreMissing = [
    ...missingFrom(CORE_ENV.database),
    ...missingFrom(CORE_ENV.encryptionKey),
    ...missingFrom(CORE_ENV.redirectBaseUrl),
    ...missingFrom(CORE_ENV.localUser),
  ];

  const core = {
    database: missingFrom(CORE_ENV.database).length === 0,
    encryptionKey: missingFrom(CORE_ENV.encryptionKey).length === 0,
    redirectBaseUrl: missingFrom(CORE_ENV.redirectBaseUrl).length === 0,
    localUser: missingFrom(CORE_ENV.localUser).length === 0,
    missingEnv: coreMissing,
  };

  const coreReady = coreMissing.length === 0;

  const platforms = await Promise.all(
    PLATFORM_ORDER.map<Promise<PlatformReadiness>>(async (platform) => {
    const adapterReady = getAdapter(platform) !== null;
    const missingEnv = await missingCredentials(PLATFORM_ENV[platform]);
    const credentialsReady = missingEnv.length === 0;

    return {
      platform,
      adapterReady,
      credentialsReady,
      missingEnv,
      // A platform is only connectable when its adapter exists, its own
      // credentials are present, AND the shared infrastructure is ready.
      connectable: adapterReady && credentialsReady && coreReady,
    };
    })
  );

  return {
    core,
    platforms,
    anyConnectable: platforms.some((p) => p.connectable),
  };
}
