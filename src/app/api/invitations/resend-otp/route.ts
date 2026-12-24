import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getAppBaseUrl } from '@/lib/email';
import { renderInvitationEmail } from '@/lib/email-templates';
import { sendEmailViaGmail } from '@/lib/google-gmail';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import {
  generateInvitationOtp,
  getRolePermissionLabels,
  hashInvitationOtp,
  INVITATION_OTP_COOLDOWN_MS,
  INVITATION_OTP_TTL_MS,
  maskEmailAddress,
} from '@/lib/invitations';
import { safeParseJson } from '@/lib/rbac';

const resendOtpSchema = z.object({
  token: z.string().trim().min(1, 'Invitation token is required'),
});

/**
 * POST /api/invitations/resend-otp
 * Generates a brand-new 6-digit OTP, invalidates the previous OTP hash,
 * resets failed attempts, and delivers the new code to the recipient via Resend.
 */
export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const { token } = resendOtpSchema.parse(body);

    const rl = checkRateLimit(
      getClientKey(request, `invite-resend-otp:${token.slice(0, 16)}`),
      {
        windowMs: 15 * 60 * 1000,
        maxRequests: 10,
      }
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many resend requests. Please wait a few minutes before trying again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const invitation = await prisma.workspaceInvitation.findUnique({
      where: { token },
      include: {
        workspace: { select: { id: true, name: true } },
        sender: { select: { name: true, email: true } },
      },
    });

    if (!invitation) {
      return NextResponse.json({ error: 'Invitation not found or invalid.' }, { status: 404 });
    }

    if (invitation.status !== 'PENDING') {
      return NextResponse.json(
        { error: `This invitation is ${invitation.status.toLowerCase()}.` },
        { status: 400 }
      );
    }

    const nowMs = Date.now();
    if (invitation.expiresAt.getTime() <= nowMs) {
      await prisma.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: 'EXPIRED' },
      });
      return NextResponse.json({ error: 'This invitation has expired.' }, { status: 400 });
    }

    if (invitation.otpVerified) {
      return NextResponse.json(
        { error: 'Your email has already been verified for this invitation.' },
        { status: 409 }
      );
    }

    if (invitation.otpSentAt) {
      const elapsedMs = nowMs - invitation.otpSentAt.getTime();
      if (elapsedMs < INVITATION_OTP_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((INVITATION_OTP_COOLDOWN_MS - elapsedMs) / 1000);
        return NextResponse.json(
          {
            error: `Please wait ${retryAfterSeconds}s before requesting a new verification code.`,
            retryAfterSeconds,
          },
          { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
        );
      }
    }

    const otp = generateInvitationOtp();
    const otpHash = hashInvitationOtp(invitation.id, invitation.email, otp);
    const otpExpiresAt = new Date(nowMs + INVITATION_OTP_TTL_MS);
    const otpSentAt = new Date(nowMs);
    const invitationUrl = `${getAppBaseUrl()}/invite/${invitation.token}`;
    const customPerms = safeParseJson<Record<string, boolean>>(invitation.permissions, {});

    const { subject, text, html } = renderInvitationEmail({
      recipientName: invitation.recipientName,
      workspaceName: invitation.workspace.name,
      inviterName: invitation.sender.name || invitation.sender.email,
      inviterEmail: invitation.sender.email,
      role: invitation.role,
      permissionSummary: getRolePermissionLabels(invitation.role, customPerms),
      personalMessage: invitation.message,
      invitationUrl,
      expiresAt: invitation.expiresAt,
      otpCode: otp,
      otpExpiresInMinutes: 10,
    });

    const delivery = await sendEmailViaGmail({
      userId: invitation.senderId,
      senderName: invitation.sender.name || invitation.sender.email,
      to: invitation.email,
      subject,
      text,
      html,
    });

    if (!delivery.sent) {
      return NextResponse.json(
        {
          error:
            delivery.reason ||
            'Failed to deliver the new verification code via Gmail API. Ask a workspace admin to resend.',
          ...(delivery.authErrorCode ? { requiresGmailAuth: true } : {}),
        },
        { status: delivery.statusCode || 502 }
      );
    }

    await prisma.workspaceInvitation.update({
      where: { id: invitation.id },
      data: {
        otpHash,
        otpExpiresAt,
        otpSentAt,
        otpAttempts: 0,
        otpVerified: false,
        otpVerifiedAt: null,
      },
    });

    return NextResponse.json({
      sent: true,
      maskedEmail: maskEmailAddress(invitation.email),
      otpExpiresAt: otpExpiresAt.toISOString(),
      resendAvailableAt: new Date(nowMs + INVITATION_OTP_COOLDOWN_MS).toISOString(),
      messageId: delivery.messageId,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid resend request' },
        { status: 400 }
      );
    }
    console.error('[Invitations/ResendOtp] Error:', error);
    return NextResponse.json({ error: 'Failed to resend verification code' }, { status: 500 });
  }
}
