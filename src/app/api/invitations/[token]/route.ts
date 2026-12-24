import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createActivityLog, createNotification, notifyWorkspaceMembers } from '@/lib/auth-utils';
import {
  getRolePermissionLabels,
  INVITATION_OTP_COOLDOWN_MS,
  MAX_INVITATION_OTP_ATTEMPTS,
  maskEmailAddress,
} from '@/lib/invitations';
import { safeParseJson } from '@/lib/rbac';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    const invitation = await prisma.workspaceInvitation.findUnique({
      where: { token },
      include: {
        workspace: {
          select: { id: true, name: true, slug: true },
        },
        sender: {
          select: { id: true, name: true, email: true, image: true },
        },
      },
    });

    if (!invitation) {
      return NextResponse.json({ error: 'Invalid invitation' }, { status: 404 });
    }

    if (invitation.status !== 'PENDING') {
      return NextResponse.json(
        { error: `Invitation is ${invitation.status.toLowerCase()}` },
        { status: 400 }
      );
    }

    if (invitation.expiresAt < new Date()) {
      await prisma.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: 'EXPIRED' },
      });
      return NextResponse.json({ error: 'Invitation has expired' }, { status: 400 });
    }

    const customPerms = safeParseJson<Record<string, boolean>>(invitation.permissions, {});
    const resendAvailableAt = invitation.otpSentAt
      ? new Date(invitation.otpSentAt.getTime() + INVITATION_OTP_COOLDOWN_MS).toISOString()
      : null;

    return NextResponse.json({
      id: invitation.id,
      email: invitation.email,
      maskedEmail: maskEmailAddress(invitation.email),
      recipientName: invitation.recipientName,
      message: invitation.message,
      role: invitation.role,
      permissions: customPerms,
      permissionLabels: getRolePermissionLabels(invitation.role, customPerms),
      workspace: invitation.workspace,
      sender: invitation.sender,
      expiresAt: invitation.expiresAt,
      otpVerified: Boolean(invitation.otpVerified),
      otpVerifiedAt: invitation.otpVerifiedAt,
      otpExpiresAt: invitation.otpExpiresAt,
      otpSentAt: invitation.otpSentAt,
      resendAvailableAt,
      otpMaxAttempts: MAX_INVITATION_OTP_ATTEMPTS,
      otpRemainingAttempts: Math.max(0, MAX_INVITATION_OTP_ATTEMPTS - (invitation.otpAttempts ?? 0)),
    });
  } catch (error) {
    console.error('Error fetching invitation:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.email) {
      return NextResponse.json({ error: 'Unauthorized. Please sign in first.' }, { status: 401 });
    }

    const { token } = await params;
    const { action } = await request.json();

    const invitation = await prisma.workspaceInvitation.findUnique({
      where: { token },
      include: {
        workspace: true,
      },
    });

    if (!invitation) {
      return NextResponse.json({ error: 'Invalid invitation' }, { status: 404 });
    }

    if (invitation.status !== 'PENDING') {
      return NextResponse.json(
        { error: `Invitation is ${invitation.status.toLowerCase()}` },
        { status: 400 }
      );
    }

    if (invitation.expiresAt < new Date()) {
      await prisma.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: 'EXPIRED' },
      });
      return NextResponse.json({ error: 'Invitation has expired' }, { status: 400 });
    }

    if (invitation.email.toLowerCase() !== session.user.email.toLowerCase()) {
      return NextResponse.json(
        { error: `This invitation was sent to ${invitation.email}. Please sign in with that email address.` },
        { status: 403 }
      );
    }

    if (action === 'reject') {
      await prisma.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: 'REJECTED', recipientId: session.user.id },
      });

      await createActivityLog({
        workspaceId: invitation.workspaceId,
        userId: session.user.id,
        type: 'INVITATION_REJECTED',
        action: `${session.user.email} declined invitation`,
        resourceType: 'invitation',
        resourceId: invitation.id,
      });

      return NextResponse.json({ success: true, message: 'Invitation rejected' });
    }

    if (action !== 'accept') {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    if (!invitation.otpVerified) {
      return NextResponse.json(
        {
          error: 'Email OTP verification is required before joining this workspace.',
          requiresOtp: true,
        },
        { status: 403 }
      );
    }

    const existingMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId: session.user.id } },
    });

    if (existingMember) {
      await prisma.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED', recipientId: session.user.id, acceptedAt: new Date() },
      });

      return NextResponse.json({
        success: true,
        message: 'Already a member',
        workspace: invitation.workspace,
      });
    }

    try {
      await prisma.$transaction(async (tx) => {
        const consumed = await tx.workspaceInvitation.updateMany({
          where: {
            id: invitation.id,
            status: 'PENDING',
            expiresAt: { gt: new Date() },
          },
          data: { status: 'ACCEPTED', recipientId: session.user.id, acceptedAt: new Date() },
        });

        if (consumed.count === 0) {
          throw new Error('INVITATION_ALREADY_USED');
        }

        await tx.workspaceMember.create({
          data: {
            workspaceId: invitation.workspaceId,
            userId: session.user.id,
            role: invitation.role,
            permissions: invitation.permissions,
          },
        });

        await tx.user.updateMany({
          where: { id: session.user.id, emailVerified: null },
          data: { emailVerified: invitation.otpVerifiedAt || new Date() },
        });
      });
    } catch (txErr) {
      if (txErr instanceof Error && txErr.message === 'INVITATION_ALREADY_USED') {
        return NextResponse.json(
          { error: 'This invitation token has already been used or expired' },
          { status: 409 }
        );
      }
      throw txErr;
    }

    await createActivityLog({
      workspaceId: invitation.workspaceId,
      userId: session.user.id,
      type: 'MEMBER_JOINED',
      action: `Joined workspace as ${invitation.role}`,
      resourceType: 'member',
      resourceId: session.user.id,
    });

    await notifyWorkspaceMembers(invitation.workspaceId, session.user.id, {
      type: 'MEMBER_JOINED',
      title: 'New Member Joined',
      message: `${session.user.name || session.user.email} joined the workspace`,
      data: { userId: session.user.id, role: invitation.role },
    });

    if (invitation.senderId !== session.user.id) {
      await createNotification({
        workspaceId: invitation.workspaceId,
        userId: invitation.senderId,
        type: 'INVITATION_ACCEPTED',
        title: 'Invitation Accepted',
        message: `${session.user.name || session.user.email} accepted your invitation`,
        data: { invitationId: invitation.id, userId: session.user.id },
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Invitation accepted',
      workspace: invitation.workspace,
    });
  } catch (error) {
    console.error('Error processing invitation:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
