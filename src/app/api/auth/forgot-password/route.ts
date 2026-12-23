import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { issueAuthToken } from '@/lib/tokens';
import { sendPasswordResetEmail } from '@/lib/email';

const forgotSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
});

export async function POST(request: NextRequest) {
  try {
    const rl = checkRateLimit(getClientKey(request, 'forgot-password'), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 10,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many password reset requests. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const { email } = forgotSchema.parse(body);
    const normalizedEmail = email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, name: true, email: true },
    });

    if (!user) {
      return NextResponse.json({
        success: true,
        message: 'If an account exists for that email, a password reset link has been sent.',
      });
    }

    const { rawToken } = await issueAuthToken('reset', normalizedEmail, 30 * 60 * 1000);
    const emailResult = await sendPasswordResetEmail({
      to: normalizedEmail,
      name: user.name,
      token: rawToken,
      expiresInMinutes: 30,
    });

    if (!emailResult.sent && !emailResult.deduped) {
      return NextResponse.json(
        { error: emailResult.reason || 'Failed to send password reset email' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      sent: emailResult.sent,
      deduped: emailResult.deduped,
      message: 'If an account exists for that email, a password reset link has been sent.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Valid email address is required' },
        { status: 400 }
      );
    }
    console.error('Forgot password error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
