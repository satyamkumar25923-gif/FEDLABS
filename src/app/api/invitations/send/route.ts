import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { hasWorkspacePermission } from '@/lib/rbac';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import {
  createAndSendWorkspaceInvitation,
  invitationPayloadSchema,
} from '@/lib/invitations';

const sendInvitationBodySchema = invitationPayloadSchema.extend({
  workspaceId: z.string().min(1, 'Workspace ID is required'),
});

/**
 * POST /api/invitations/send
 * Validates workspace ownership/permissions, persists a single-use cryptographic
 * invitation token, and sends the invitation email via Resend.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = checkRateLimit(getClientKey(request, `invite-send:${session.user.id}`), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 30,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many invitation requests. Please wait a few minutes and try again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const validated = sendInvitationBodySchema.parse(body);

    const permCheck = await hasWorkspacePermission(
      validated.workspaceId,
      session.user.id,
      'manageMembers'
    );
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json(
        { error: 'Insufficient permissions to invite team members' },
        { status: 403 }
      );
    }

    const result = await createAndSendWorkspaceInvitation({
      workspaceId: validated.workspaceId,
      senderId: session.user.id,
      inviterName: session.user.name || session.user.email,
      inviterEmail: session.user.email,
      email: validated.email,
      recipientName: validated.recipientName,
      role: validated.role,
      personalMessage: validated.message,
      permissions: validated.permissions,
      strictEmailDelivery: true,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          ...(result.requiresGmailAuth ? { requiresGmailAuth: true } : {}),
        },
        { status: result.status }
      );
    }

    return NextResponse.json(result.invitation, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid invitation input', issues: error.issues },
        { status: 400 }
      );
    }
    console.error('[Invitations/Send] Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
