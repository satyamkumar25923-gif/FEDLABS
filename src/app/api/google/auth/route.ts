import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { hasWorkspacePermission } from '@/lib/rbac';
import { generatePkcePair } from '@/lib/social/oauth';
import {
  buildGmailAuthorizationUrl,
  getGmailConnectionSummary,
  getGoogleOAuthConfig,
  revokeAndDisconnectGmail,
} from '@/lib/google-gmail';

const startAuthSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    redirectPath: z.string().trim().optional(),
  })
  .optional();

/**
 * GET /api/google/auth
 * Returns whether the current user has a connected Gmail account (without secrets).
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const summary = await getGmailConnectionSummary(session.user.id);
  return NextResponse.json(summary);
}

/**
 * POST /api/google/auth
 * Initiates Google OAuth 2.0 flow with PKCE & CSRF state for `gmail.send`.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let rawBody: unknown = undefined;
    try {
      const text = await request.text();
      if (text.trim()) {
        rawBody = JSON.parse(text);
      }
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = startAuthSchema.parse(rawBody);
    const workspaceId = parsed?.workspaceId;

    if (workspaceId) {
      const permCheck = await hasWorkspacePermission(
        workspaceId,
        session.user.id,
        'manageMembers'
      );
      if (!permCheck.member) {
        return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
      }
      if (!permCheck.allowed) {
        return NextResponse.json(
          { error: 'Insufficient permissions to manage team invitations' },
          { status: 403 }
        );
      }
    }

    const config = getGoogleOAuthConfig();
    if (!config.configured) {
      return NextResponse.json(
        {
          error:
            'Google Cloud OAuth is not configured on the server. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI in your environment variables.',
          missingEnvVars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
          redirectUri: config.redirectUri,
        },
        { status: 503 }
      );
    }

    const defaultRedirect = workspaceId ? `/dashboard/${workspaceId}/team` : '/dashboard';
    const safeRedirectPath =
      parsed?.redirectPath && parsed.redirectPath.startsWith('/')
        ? parsed.redirectPath
        : defaultRedirect;

    const state = crypto.randomBytes(32).toString('hex');
    const pkce = generatePkcePair();

    await prisma.oAuthState.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });

    await prisma.oAuthState.create({
      data: {
        state,
        workspaceId: workspaceId || 'global',
        userId: session.user.id,
        platform: 'GMAIL',
        codeVerifier: pkce.codeVerifier,
        redirectPath: safeRedirectPath,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const authUrl = buildGmailAuthorizationUrl(config, state, pkce.codeChallenge);
    return NextResponse.json({ authUrl, state });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid request payload' },
        { status: 400 }
      );
    }
    console.error('[Google/Auth] Error starting OAuth:', error);
    return NextResponse.json({ error: 'Failed to start Gmail authorization' }, { status: 500 });
  }
}

/**
 * DELETE /api/google/auth
 * Revokes stored Google tokens and disconnects the user's Gmail connection.
 */
export async function DELETE() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await revokeAndDisconnectGmail(session.user.id);
  return NextResponse.json({ success: true });
}
