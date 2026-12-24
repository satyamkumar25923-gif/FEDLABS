import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { issueAuthToken } from '@/lib/tokens';
import { sendVerificationEmail, sendWelcomeEmail } from '@/lib/email';

const signupSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().email('Valid email is required'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
});

export async function POST(request: NextRequest) {
  try {
    const rl = checkRateLimit(getClientKey(request, 'signup'), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 20,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many signup attempts. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const validated = signupSchema.parse(body);
    const normalizedEmail = validated.email.toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists' },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(validated.password, 10);

    const user = await prisma.user.create({
      data: {
        name: validated.name,
        email: normalizedEmail,
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        createdAt: true,
      },
    });

    const { rawToken } = await issueAuthToken('verify', normalizedEmail, 24 * 60 * 60 * 1000);

    const welcomeResult = await sendWelcomeEmail({ to: normalizedEmail, name: validated.name });
    const verificationResult = await sendVerificationEmail({
      to: normalizedEmail,
      name: validated.name,
      token: rawToken,
      expiresInHours: 24,
    });

    return NextResponse.json(
      {
        user,
        emailDelivery: {
          welcome: welcomeResult,
          verification: verificationResult,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid input', issues: error.issues },
        { status: 400 }
      );
    }
    console.error('Signup error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
