import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createActivityLog } from '@/lib/auth-utils';
import { getAppBaseUrl } from '@/lib/email';
import { renderInvitationEmail } from '@/lib/email-templates';
import { sendEmailViaGmail } from '@/lib/google-gmail';
import {
  generateInvitationOtp,
  getRolePermissionLabels,
  hashInvitationOtp,
  INVITATION_OTP_TTL_MS,
  sanitizeInvitationForClient,
} from '@/lib/invitations';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { hasWorkspacePermission, safeParseJson } from '@/lib/rbac';

/**
 * POST /api/workspaces/[id]/invitations/[invitationId]
 * Resends a pending (or re-activates an expired) invitation with a fresh
 * single-use token and 7-day expiration via Resend.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; invitationId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = checkRateLimit(getClientKey(request, `invite-resend:${session.user.id}`), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 30,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many resend requests. Please wait a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const { id, invitationId } = await params;

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageMembers');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to resend invitations' }, { status: 403 });
    }

    const invitation = await prisma.workspaceInvitation.findUnique({
      where: { id: invitationId },
      include: { workspace: { select: { name: true } } },
    });

    if (!invitation || invitation.workspaceId !== id) {
      return NextResponse.json({ error: 'Invitation not found' }, { status: 404 });
    }

    if (invitation.status === 'ACCEPTED' || invitation.status === 'REVOKED') {
      return NextResponse.json(
        { error: `Cannot resend an invitation that has been ${invitation.status.toLowerCase()}` },
        { status: 400 }
      );
    }

    const now = Date.now();
    const newToken = crypto.randomBytes(32).toString('hex');
    const newExpiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000);
    const newOtp = generateInvitationOtp();
    const newOtpHash = hashInvitationOtp(invitation.id, invitation.email, newOtp);
    const newOtpExpiresAt = new Date(now + INVITATION_OTP_TTL_MS);
    const newOtpSentAt = new Date(now);
    const invitationUrl = `${getAppBaseUrl()}/invite/${newToken}`;
    const customPerms = safeParseJson<Record<string, boolean>>(invitation.permissions, {});

    const { subject, text, html } = renderInvitationEmail({
      recipientName: invitation.recipientName,
      workspaceName: invitation.workspace.name,
      inviterName: session.user.name || session.user.email,
      inviterEmail: session.user.email,
      role: invitation.role,
      permissionSummary: getRolePermissionLabels(invitation.role, customPerms),
      personalMessage: invitation.message,
      invitationUrl,
      expiresAt: newExpiresAt,
      otpCode: newOtp,
      otpExpiresInMinutes: 10,
    });

    const emailResult = await sendEmailViaGmail({
      userId: session.user.id,
      senderName: session.user.name || session.user.email,
      to: invitation.email,
      subject,
      text,
      html,
    });

    if (!emailResult.sent) {
      return NextResponse.json(
        {
          error:
            emailResult.reason ||
            'Failed to resend invitation email via Gmail API.',
          ...(emailResult.authErrorCode ? { requiresGmailAuth: true } : {}),
        },
        { status: emailResult.statusCode || 502 }
      );
    }

    const updated = await prisma.workspaceInvitation.update({
      where: { id: invitationId },
      data: {
        token: newToken,
        status: 'PENDING',
        expiresAt: newExpiresAt,
        senderId: session.user.id,
        otpHash: newOtpHash,
        otpExpiresAt: newOtpExpiresAt,
        otpSentAt: newOtpSentAt,
        otpVerified: false,
        otpVerifiedAt: null,
        otpAttempts: 0,
      },
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'INVITATION_RESENT',
      action: `Resent invitation to ${invitation.email}`,
      resourceType: 'invitation',
      resourceId: invitation.id,
    });

    return NextResponse.json({
      success: true,
      emailSent: true,
      invitation: sanitizeInvitationForClient(updated),
      invitationUrl,
      messageId: emailResult.messageId,
    });
  } catch (error) {
    console.error('Error resending invitation:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; invitationId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, invitationId } = await params;

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageMembers');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to revoke invitations' }, { status: 403 });
    }

    const invitation = await prisma.workspaceInvitation.findUnique({
      where: { id: invitationId },
    });

    if (!invitation || invitation.workspaceId !== id) {
      return NextResponse.json({ error: 'Invitation not found' }, { status: 404 });
    }

    if (invitation.status !== 'PENDING') {
      return NextResponse.json(
        { error: `Cannot revoke invitation that is already ${invitation.status.toLowerCase()}` },
        { status: 400 }
      );
    }

    const updated = await prisma.workspaceInvitation.update({
      where: { id: invitationId },
      data: { status: 'REVOKED', otpHash: null, otpExpiresAt: null },
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'INVITATION_REVOKED',
      action: `Revoked invitation for ${invitation.email}`,
      resourceType: 'invitation',
      resourceId: invitation.id,
      metadata: { email: invitation.email },
    });

    return NextResponse.json({ success: true, invitation: updated });
  } catch (error) {
    console.error('Error revoking invitation:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
