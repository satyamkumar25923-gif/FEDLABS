import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import {
  MAX_INVITATION_OTP_ATTEMPTS,
  maskEmailAddress,
  verifyInvitationOtpHash,
} from '@/lib/invitations';

const verifyOtpSchema = z.object({
  token: z.string().trim().min(1, 'Invitation token is required'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Please enter the complete 6-digit verification code'),
});

/**
 * POST /api/invitations/verify-otp
 * Verifies the 6-digit email OTP bound to a pending invitation, enforcing
 * 10-minute expiration, attempt limits, and single-use consumption.
 */
export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const { token, otp } = verifyOtpSchema.parse(body);

    const rl = checkRateLimit(
      getClientKey(request, `invite-verify-otp:${token.slice(0, 16)}`),
      {
        windowMs: 15 * 60 * 1000,
        maxRequests: 15,
      }
    );
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: 'Too many verification attempts. Please wait a few minutes or request a new code.',
        },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const invitation = await prisma.workspaceInvitation.findUnique({
      where: { token },
      include: {
        workspace: { select: { id: true, name: true, slug: true } },
      },
    });

    if (!invitation) {
      return NextResponse.json({ error: 'Invitation not found or invalid.' }, { status: 404 });
    }

    if (invitation.status !== 'PENDING') {
      return NextResponse.json(
        { error: `This invitation has already been ${invitation.status.toLowerCase()}.` },
        { status: 400 }
      );
    }

    const now = new Date();
    if (invitation.expiresAt <= now) {
      await prisma.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: 'EXPIRED' },
      });
      return NextResponse.json({ error: 'This invitation has expired.' }, { status: 400 });
    }

    if (invitation.otpVerified) {
      return NextResponse.json(
        { error: 'This verification code has already been used.' },
        { status: 409 }
      );
    }

    if (invitation.otpAttempts >= MAX_INVITATION_OTP_ATTEMPTS) {
      return NextResponse.json(
        {
          error:
            'Maximum verification attempts reached. Please click Resend Code to receive a new 6-digit OTP.',
          remainingAttempts: 0,
        },
        { status: 429 }
      );
    }

    if (!invitation.otpHash || !invitation.otpExpiresAt || invitation.otpExpiresAt <= now) {
      return NextResponse.json(
        {
          error: 'Your verification code has expired. Please request a new code.',
          otpExpired: true,
        },
        { status: 400 }
      );
    }

    const isMatch = verifyInvitationOtpHash(
      invitation.id,
      invitation.email,
      otp,
      invitation.otpHash
    );

    if (!isMatch) {
      const updated = await prisma.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { otpAttempts: { increment: 1 } },
        select: { otpAttempts: true },
      });
      const remainingAttempts = Math.max(0, MAX_INVITATION_OTP_ATTEMPTS - updated.otpAttempts);
      return NextResponse.json(
        {
          error:
            remainingAttempts > 0
              ? `Incorrect verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`
              : 'Maximum verification attempts reached. Please click Resend Code to get a new OTP.',
          remainingAttempts,
        },
        { status: remainingAttempts > 0 ? 400 : 429 }
      );
    }

    const verifiedAt = new Date();
    const consumed = await prisma.workspaceInvitation.updateMany({
      where: {
        id: invitation.id,
        status: 'PENDING',
        otpVerified: false,
        otpHash: invitation.otpHash,
        otpExpiresAt: { gt: verifiedAt },
      },
      data: {
        otpVerified: true,
        otpVerifiedAt: verifiedAt,
        otpHash: null,
        otpAttempts: 0,
      },
    });

    if (consumed.count === 0) {
      return NextResponse.json(
        { error: 'This verification code has already been used or expired.' },
        { status: 409 }
      );
    }

    await prisma.user.updateMany({
      where: { email: invitation.email.toLowerCase(), emailVerified: null },
      data: { emailVerified: verifiedAt },
    });

    return NextResponse.json({
      verified: true,
      emailVerified: true,
      email: invitation.email,
      maskedEmail: maskEmailAddress(invitation.email),
      workspace: invitation.workspace,
      role: invitation.role,
      message: 'Email verified successfully. Sign in or register to join the workspace.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid verification input' },
        { status: 400 }
      );
    }
    console.error('[Invitations/VerifyOtp] Error:', error);
    return NextResponse.json({ error: 'Failed to verify OTP' }, { status: 500 });
  }
}
