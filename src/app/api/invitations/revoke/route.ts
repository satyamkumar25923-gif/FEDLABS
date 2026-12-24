import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createActivityLog } from '@/lib/auth-utils';
import { hasWorkspacePermission } from '@/lib/rbac';

const revokeSchema = z.object({
  invitationId: z.string().trim().min(1, 'Invitation ID is required'),
  workspaceId: z.string().trim().min(1).optional(),
});

/**
 * POST /api/invitations/revoke
 * Revokes a pending workspace invitation and clears any unused OTP hash.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const { invitationId, workspaceId } = revokeSchema.parse(body);

    const invitation = await prisma.workspaceInvitation.findUnique({
      where: { id: invitationId },
    });

    if (!invitation || (workspaceId && invitation.workspaceId !== workspaceId)) {
      return NextResponse.json({ error: 'Invitation not found' }, { status: 404 });
    }

    const permCheck = await hasWorkspacePermission(
      invitation.workspaceId,
      session.user.id,
      'manageMembers'
    );
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json(
        { error: 'Insufficient permissions to revoke invitations' },
        { status: 403 }
      );
    }

    if (invitation.status !== 'PENDING') {
      return NextResponse.json(
        { error: `Cannot revoke an invitation that is ${invitation.status.toLowerCase()}` },
        { status: 400 }
      );
    }

    await prisma.workspaceInvitation.update({
      where: { id: invitation.id },
      data: {
        status: 'REVOKED',
        otpHash: null,
        otpExpiresAt: null,
      },
    });

    await createActivityLog({
      workspaceId: invitation.workspaceId,
      userId: session.user.id,
      type: 'INVITATION_REVOKED',
      action: `Revoked invitation for ${invitation.email}`,
      resourceType: 'invitation',
      resourceId: invitation.id,
    });

    return NextResponse.json({ success: true, status: 'REVOKED' });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid revoke payload' },
        { status: 400 }
      );
    }
    console.error('[Invitations/Revoke] Error:', error);
    return NextResponse.json({ error: 'Failed to revoke invitation' }, { status: 500 });
  }
}
