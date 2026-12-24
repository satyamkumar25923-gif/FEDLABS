import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { issueAuthToken } from '@/lib/tokens';
import { sendVerificationEmail } from '@/lib/email';

const resendSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
});

export async function POST(request: NextRequest) {
  try {
    const rl = checkRateLimit(getClientKey(request, 'resend-verify'), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 10,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many verification requests. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const { email } = resendSchema.parse(body);
    const normalizedEmail = email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, name: true, email: true, emailVerified: true },
    });

    if (!user) {
      // Avoid enumerating user accounts
      return NextResponse.json({
        sent: true,
        message: 'If an unverified account exists for that email, a verification link has been sent.',
      });
    }

    if (user.emailVerified) {
      return NextResponse.json({
        alreadyVerified: true,
        message: 'This email address is already verified.',
      });
    }

    const { rawToken } = await issueAuthToken('verify', normalizedEmail, 24 * 60 * 60 * 1000);
    const emailResult = await sendVerificationEmail({
      to: normalizedEmail,
      name: user.name,
      token: rawToken,
      expiresInHours: 24,
    });

    if (!emailResult.sent && !emailResult.deduped) {
      return NextResponse.json(
        { error: emailResult.reason || 'Failed to send verification email' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      sent: emailResult.sent,
      deduped: emailResult.deduped,
      messageId: emailResult.messageId,
      message: emailResult.deduped
        ? 'A verification email was just sent. Please check your inbox before requesting another.'
        : 'Verification email sent. Please check your inbox.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Valid email address is required' },
        { status: 400 }
      );
    }
    console.error('Resend verification error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
