import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createActivityLog } from '@/lib/auth-utils';
import { encryptToken } from '@/lib/crypto';
import { getAppBaseUrl } from '@/lib/email';
import { exchangeGoogleCodeForTokens, GmailAuthError } from '@/lib/google-gmail';

function buildRedirectUrl(path: string, params: Record<string, string>): URL {
  const baseUrl = getAppBaseUrl();
  const safePath = path.startsWith('/') ? path : '/dashboard';
  const url = new URL(safePath, baseUrl);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return url;
}

/**
 * GET /api/google/callback
 * Validates OAuth CSRF state, exchanges Google authorization code for tokens,
 * verifies `gmail.send` scope, encrypts tokens at rest, and persists connection.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const oauthError = searchParams.get('error');
  const oauthErrorDescription = searchParams.get('error_description');

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    const signInUrl = new URL('/auth/signin', getAppBaseUrl());
    signInUrl.searchParams.set('callbackUrl', '/dashboard');
    return NextResponse.redirect(signInUrl);
  }

  if (!state) {
    return NextResponse.redirect(
      buildRedirectUrl('/dashboard', {
        gmailError: 'Missing OAuth state parameter from Google callback.',
      })
    );
  }

  const storedState = await prisma.oAuthState.findUnique({
    where: { state },
  });

  if (!storedState || storedState.platform !== 'GMAIL') {
    return NextResponse.redirect(
      buildRedirectUrl('/dashboard', {
        gmailError: 'Invalid or expired Gmail OAuth state. Please try connecting again.',
      })
    );
  }

  // Consume state immediately so it cannot be replayed
  await prisma.oAuthState.delete({ where: { id: storedState.id } }).catch(() => {});

  const targetPath = storedState.redirectPath || '/dashboard';

  if (storedState.userId !== session.user.id) {
    return NextResponse.redirect(
      buildRedirectUrl(targetPath, {
        gmailError: 'OAuth session mismatch. Please sign in and retry connecting Gmail.',
      })
    );
  }

  if (storedState.expiresAt <= new Date()) {
    return NextResponse.redirect(
      buildRedirectUrl(targetPath, {
        gmailError: 'Gmail authorization session expired. Please try again.',
      })
    );
  }

  if (oauthError || !code) {
    const reason =
      oauthErrorDescription || oauthError || 'Google did not return an authorization code.';
    return NextResponse.redirect(buildRedirectUrl(targetPath, { gmailError: reason }));
  }

  try {
    const tokens = await exchangeGoogleCodeForTokens({
      code,
      codeVerifier: storedState.codeVerifier,
    });

    const gmailEmail = tokens.email || session.user.email.toLowerCase();
    const existing = await prisma.gmailConnection.findUnique({
      where: { userId: session.user.id },
      select: { refreshToken: true },
    });

    const encryptedAccess = encryptToken(tokens.accessToken);
    const encryptedRefresh = tokens.refreshToken
      ? encryptToken(tokens.refreshToken)
      : existing?.refreshToken || null;

    await prisma.gmailConnection.upsert({
      where: { userId: session.user.id },
      create: {
        userId: session.user.id,
        email: gmailEmail,
        accessToken: encryptedAccess,
        refreshToken: encryptedRefresh,
        tokenExpiresAt: tokens.expiresAt,
        scope: tokens.scope,
        status: 'CONNECTED',
        lastError: null,
      },
      update: {
        email: gmailEmail,
        accessToken: encryptedAccess,
        ...(encryptedRefresh ? { refreshToken: encryptedRefresh } : {}),
        tokenExpiresAt: tokens.expiresAt,
        scope: tokens.scope,
        status: 'CONNECTED',
        lastError: null,
        connectedAt: new Date(),
      },
    });

    if (storedState.workspaceId && storedState.workspaceId !== 'global') {
      await createActivityLog({
        workspaceId: storedState.workspaceId,
        userId: session.user.id,
        type: 'GMAIL_CONNECTED',
        action: `Connected Gmail account ${gmailEmail} for team invitations`,
        resourceType: 'gmail_connection',
        resourceId: session.user.id,
      }).catch(() => {});
    }

    return NextResponse.redirect(
      buildRedirectUrl(targetPath, {
        gmailConnected: '1',
        gmailEmail,
      })
    );
  } catch (err) {
    const message =
      err instanceof GmailAuthError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Failed to complete Gmail authorization.';
    return NextResponse.redirect(buildRedirectUrl(targetPath, { gmailError: message }));
  }
}
