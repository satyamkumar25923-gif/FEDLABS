import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { issueEmailSignInCredentials } from '@/lib/tokens';
import { sendSignInCodeEmail } from '@/lib/email';

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  callbackUrl: z.string().optional(),
});

const SIGNIN_CODE_TTL_MS = 10 * 60 * 1000;

/**
 * Sends a 6-digit verification code and single-use sign-in link to the user's actual email via Resend.
 */
export async function POST(request: NextRequest) {
  try {
    const rl = checkRateLimit(getClientKey(request, 'email-signin'), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 15,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many sign-in code requests. Please wait a few minutes and try again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const parsed = requestSchema.parse(body);
    const normalizedEmail = parsed.email;
    const safeCallbackUrl =
      parsed.callbackUrl && parsed.callbackUrl.startsWith('/') ? parsed.callbackUrl : '/dashboard';

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, name: true },
    });

    const { code, rawToken, expiresAt } = await issueEmailSignInCredentials(
      normalizedEmail,
      SIGNIN_CODE_TTL_MS
    );

    const delivery = await sendSignInCodeEmail({
      to: normalizedEmail,
      name: existingUser?.name,
      code,
      token: rawToken,
      callbackUrl: safeCallbackUrl,
      expiresInMinutes: 10,
    });

    if (!delivery.sent) {
      return NextResponse.json(
        {
          sent: false,
          error:
            delivery.reason ||
            'Could not deliver the sign-in email. Check Resend configuration or sign in with password.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      sent: true,
      email: normalizedEmail,
      isNewUser: !existingUser,
      expiresAt: expiresAt.toISOString(),
      messageId: delivery.messageId,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Please enter a valid email address' },
        { status: 400 }
      );
    }
    console.error('[EmailSignIn] Error sending sign-in code:', error);
    return NextResponse.json({ error: 'Failed to send sign-in email' }, { status: 500 });
  }
}
