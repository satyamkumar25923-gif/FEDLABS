import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { consumeAuthToken } from '@/lib/tokens';

const resetSchema = z.object({
  token: z.string().trim().min(16, 'Reset token is required'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
});

export async function POST(request: NextRequest) {
  try {
    const rl = checkRateLimit(getClientKey(request, 'reset-password'), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 15,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const { token, password } = resetSchema.parse(body);

    const tokenCheck = await consumeAuthToken('reset', token);
    if (!tokenCheck.valid) {
      return NextResponse.json({ error: tokenCheck.reason }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { email: tokenCheck.email },
      select: { id: true, email: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return NextResponse.json({
      success: true,
      message: 'Your password has been reset. You can now sign in with your new password.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid input', issues: error.issues },
        { status: 400 }
      );
    }
    console.error('Reset password error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
