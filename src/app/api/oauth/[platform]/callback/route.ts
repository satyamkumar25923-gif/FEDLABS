import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createActivityLog } from "@/lib/auth-utils";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { PLATFORMS } from "@/lib/connections/platforms";
import { upsertConnection } from "@/lib/connections/repo";
import { encryptToken } from "@/lib/crypto";
import { safeEquals } from "@/lib/crypto/secret-box";
import { STATE_COOKIE } from "@/lib/oauth/cookies";
import { exchangeCode } from "@/lib/oauth/flow";
import { DEFAULT_RETURN_PATH, resultUrl } from "@/lib/oauth/redirect";
import { getAdapter } from "@/lib/oauth/registry";
import { consumeState } from "@/lib/oauth/state-store";
import { OAuthProviderError } from "@/lib/oauth/types";
import { prisma } from "@/lib/prisma";
import { hasWorkspacePermission } from "@/lib/rbac";
import {
  exchangeCodeForTokensAndProfile,
  getOAuthConfig,
  normalizePlatform,
} from "@/lib/social/oauth";

export const dynamic = "force-dynamic";

async function handlePlatformConnectorCallback(
  request: NextRequest,
  rawPlatform: string
) {
  const url = new URL(request.url);
  const adapter = getAdapter(rawPlatform);
  if (!adapter) {
    return NextResponse.json({ error: "Unknown platform" }, { status: 404 });
  }

  const fail = (code: string, returnPath = DEFAULT_RETURN_PATH) => {
    const response = NextResponse.redirect(
      new URL(resultUrl(returnPath, code, adapter.id), url.origin),
      302
    );
    response.cookies.delete(STATE_COOKIE);
    return response;
  };

  // 1. The user pressed Cancel on the provider's screen. Not an error.
  const providerError = url.searchParams.get("error");
  if (providerError) {
    console.warn(
      `[oauth:${adapter.id}:callback] provider error`,
      providerError,
      url.searchParams.get("error_description")
    );
    const denied = ["access_denied", "user_denied", "user_cancelled_authorize"];
    if (denied.includes(providerError)) return fail("denied");

    const scopeRejected = [
      "unauthorized_scope_error",
      "invalid_scope",
      "invalid_request_scope",
    ];
    if (scopeRejected.includes(providerError)) return fail("scope_rejected");

    const redirectRejected = [
      "redirect_uri_mismatch",
      "invalid_redirect_uri",
      "invalid_request_redirect_uri",
    ];
    if (redirectRejected.includes(providerError)) return fail("redirect_mismatch");

    return fail("exchange_failed");
  }

  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state");
  const stateCookie = request.cookies.get(STATE_COOKIE)?.value;

  // 2. Both copies must exist and match.
  if (!code || !stateParam || !stateCookie || !safeEquals(stateParam, stateCookie)) {
    return fail("state_invalid");
  }

  try {
    // 3. Redeem exactly once.
    const saved = await consumeState(stateParam);
    if (!saved) return fail("state_invalid");

    if (saved.platform !== adapter.id) return fail("state_invalid");

    const userId = getCurrentUserId();
    if (saved.user_id !== userId) return fail("state_invalid");

    const returnPath = saved.return_path || DEFAULT_RETURN_PATH;

    // 4. Exchange authorization code for tokens.
    let tokens;
    try {
      tokens = await exchangeCode({
        adapter,
        code,
        redirectUri: saved.redirect_uri,
        codeVerifier: saved.code_verifier,
        requestedScopes: saved.requested_scopes,
      });
    } catch (error) {
      console.error(`[oauth:${adapter.id}:callback] exchange failed`, error);
      const networkFailure =
        error instanceof OAuthProviderError && error.code === "network_error";
      return fail(networkFailure ? "network_error" : "exchange_failed", returnPath);
    }

    // 5. Fetch identity.
    let identity;
    try {
      identity = await adapter.fetchIdentity(tokens);
    } catch (error) {
      console.error(`[oauth:${adapter.id}:callback] identity failed`, error);
      const networkFailure =
        error instanceof OAuthProviderError && error.code === "network_error";
      return fail(networkFailure ? "network_error" : "identity_failed", returnPath);
    }

    const required = PLATFORMS[adapter.id].scopes
      .filter((s) => s.required)
      .map((s) => s.scope);
    const granted = new Set(tokens.scopes);
    const missing = required.filter((s) => !granted.has(s));

    const status = missing.length > 0 ? "scope_insufficient" : "connected";
    const statusDetail =
      missing.length > 0
        ? `Some required permissions were not granted: ${missing.join(", ")}.`
        : null;

    // 6. Encrypt and persist.
    await upsertConnection({
      userId,
      platform: adapter.id,
      identity,
      tokens,
      status,
      statusDetail,
    });

    const landedElsewhere =
      saved.mode === "reconnect" &&
      saved.reconnect_connection_id !== null &&
      status === "connected";

    const resultCode = landedElsewhere
      ? "ok"
      : missing.length > 0
        ? "partial_scopes"
        : "ok";

    const response = NextResponse.redirect(
      new URL(resultUrl(returnPath, resultCode, adapter.id), url.origin),
      302
    );
    response.cookies.delete(STATE_COOKIE);
    return response;
  } catch (error) {
    console.error(`[oauth:${adapter.id}:callback] unexpected`, error);
    return fail("exchange_failed");
  }
}

async function handleWorkspaceSocialCallback(
  request: NextRequest,
  rawPlatform: string
) {
  const platform = normalizePlatform(rawPlatform);
  const { searchParams } = new URL(request.url);
  const state = searchParams.get("state");
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error_description") || searchParams.get("error");

  if (!platform) {
    return NextResponse.json({ error: "Unsupported OAuth platform" }, { status: 400 });
  }

  if (!state) {
    return NextResponse.json({ error: "Missing OAuth state parameter" }, { status: 400 });
  }

  const storedState = await prisma.oAuthState.findUnique({ where: { state } });
  if (!storedState) {
    return NextResponse.json({ error: "Invalid or already used OAuth state" }, { status: 400 });
  }

  // Single-use state token: delete immediately
  await prisma.oAuthState.delete({ where: { id: storedState.id } });

  const redirectBase = new URL(
    storedState.redirectPath || `/dashboard/${storedState.workspaceId}/settings?tab=accounts`,
    request.url
  );

  if (storedState.platform !== platform || storedState.expiresAt < new Date()) {
    redirectBase.searchParams.set("oauthError", "OAuth state expired or platform mismatch. Please try again.");
    return NextResponse.redirect(redirectBase);
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id || session.user.id !== storedState.userId) {
    redirectBase.searchParams.set("oauthError", "Authenticated user mismatch during OAuth callback.");
    return NextResponse.redirect(redirectBase);
  }

  const permCheck = await hasWorkspacePermission(
    storedState.workspaceId,
    session.user.id,
    "manageSocialAccounts"
  );
  if (!permCheck.allowed) {
    redirectBase.searchParams.set("oauthError", "You no longer have permission to connect accounts.");
    return NextResponse.redirect(redirectBase);
  }

  if (oauthError || !code) {
    redirectBase.searchParams.set("oauthError", oauthError || "Authorization was cancelled or failed.");
    return NextResponse.redirect(redirectBase);
  }

  const config = getOAuthConfig(platform);
  if (!config) {
    redirectBase.searchParams.set("oauthError", `${platform} OAuth configuration missing on server.`);
    return NextResponse.redirect(redirectBase);
  }

  try {
    const profile = await exchangeCodeForTokensAndProfile(config, code, storedState.codeVerifier);
    const tokenExpiresAt = profile.expiresIn
      ? new Date(Date.now() + profile.expiresIn * 1000)
      : null;

    const account = await prisma.socialAccount.upsert({
      where: {
        workspaceId_platform_platformAccountId: {
          workspaceId: storedState.workspaceId,
          platform,
          platformAccountId: profile.platformAccountId,
        },
      },
      update: {
        accountName: profile.accountName,
        accountUsername: profile.accountUsername,
        accessToken: encryptToken(profile.accessToken),
        refreshToken: profile.refreshToken ? encryptToken(profile.refreshToken) : undefined,
        tokenExpiresAt,
        scope: profile.scope,
        status: "CONNECTED",
      },
      create: {
        workspaceId: storedState.workspaceId,
        platform,
        platformAccountId: profile.platformAccountId,
        accountName: profile.accountName,
        accountUsername: profile.accountUsername,
        accessToken: encryptToken(profile.accessToken),
        refreshToken: profile.refreshToken ? encryptToken(profile.refreshToken) : null,
        tokenExpiresAt,
        scope: profile.scope,
        status: "CONNECTED",
        ownerId: session.user.id,
      },
    });

    await prisma.accountPermission.upsert({
      where: {
        socialAccountId_userId: { socialAccountId: account.id, userId: session.user.id },
      },
      update: {
        canRead: true,
        canWrite: true,
        canPublish: true,
        canManage: true,
      },
      create: {
        socialAccountId: account.id,
        userId: session.user.id,
        canRead: true,
        canWrite: true,
        canPublish: true,
        canManage: true,
      },
    });

    await createActivityLog({
      workspaceId: storedState.workspaceId,
      userId: session.user.id,
      type: "SOCIAL_ACCOUNT_CONNECTED",
      action: `Connected ${platform} account via OAuth: ${profile.accountName}`,
      resourceType: "socialAccount",
      resourceId: account.id,
      metadata: { platform, accountName: profile.accountName, oauth: true },
    });

    redirectBase.searchParams.set("oauthSuccess", `${profile.accountName} (${platform}) connected successfully.`);
    return NextResponse.redirect(redirectBase);
  } catch (err) {
    console.error("OAuth callback error:", err);
    redirectBase.searchParams.set(
      "oauthError",
      err instanceof Error ? err.message : "Failed to complete OAuth connection"
    );
    return NextResponse.redirect(redirectBase);
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ platform: string }> }
) {
  const { platform } = await params;

  // Platform-connector OAuth flow (started via /api/oauth/[platform]/start)
  // always sets STATE_COOKIE; workspace social account flow (started via
  // /api/oauth/[platform]/authorize) stores state in Prisma without a cookie.
  if (request.cookies.get(STATE_COOKIE)?.value) {
    return handlePlatformConnectorCallback(request, platform);
  }

  return handleWorkspaceSocialCallback(request, platform);
}
