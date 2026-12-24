import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { hasWorkspacePermission } from '@/lib/rbac';
import {
  buildAuthorizationUrl,
  generatePkcePair,
  getOAuthConfig,
  getRequiredEnvVarsForPlatform,
  normalizePlatform,
} from '@/lib/social/oauth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ platform: string }> }
) {
  const { platform: rawPlatform } = await params;
  const platform = normalizePlatform(rawPlatform);
  const { searchParams } = new URL(request.url);
  const workspaceId = searchParams.get('workspaceId') || '';

  if (!platform) {
    return NextResponse.json({ error: 'Unsupported OAuth platform' }, { status: 400 });
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    const signInUrl = new URL('/auth/signin', request.url);
    signInUrl.searchParams.set('callbackUrl', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(signInUrl);
  }

  if (!workspaceId) {
    return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });
  }

  const permCheck = await hasWorkspacePermission(workspaceId, session.user.id, 'manageSocialAccounts');
  if (!permCheck.allowed) {
    return NextResponse.json({ error: 'Insufficient permissions to connect social accounts' }, { status: 403 });
  }

  const config = getOAuthConfig(platform);
  if (!config) {
    const missing = getRequiredEnvVarsForPlatform(platform).join(', ');
    const errorUrl = new URL(`/dashboard/${workspaceId}/settings`, request.url);
    errorUrl.searchParams.set('tab', 'accounts');
    errorUrl.searchParams.set(
      'oauthError',
      `${platform} OAuth is not configured on the server. Set ${missing} in your environment variables.`
    );
    return NextResponse.redirect(errorUrl);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const pkce = platform === 'X' ? generatePkcePair() : null;

  await prisma.oAuthState.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });

  await prisma.oAuthState.create({
    data: {
      state,
      workspaceId,
      userId: session.user.id,
      platform,
      codeVerifier: pkce?.codeVerifier ?? null,
      redirectPath: `/dashboard/${workspaceId}/settings?tab=accounts`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });

  const authUrl = buildAuthorizationUrl(config, state, pkce?.codeChallenge);
  return NextResponse.redirect(authUrl);
}
