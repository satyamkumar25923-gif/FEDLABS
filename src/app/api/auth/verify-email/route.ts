import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { consumeAuthToken } from '@/lib/tokens';

const verifySchema = z.object({
  token: z.string().trim().min(16, 'Verification token is required'),
});

async function handleVerification(token: string) {
  const result = await consumeAuthToken('verify', token);
  if (!result.valid) {
    return NextResponse.json({ error: result.reason }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { email: result.email },
    select: { id: true, email: true, emailVerified: true },
  });

  if (!user) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { emailVerified: user.emailVerified ?? new Date() },
    select: { id: true, email: true, emailVerified: true },
  });

  return NextResponse.json({
    verified: true,
    email: updated.email,
    emailVerified: updated.emailVerified,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token } = verifySchema.parse(body);
    return handleVerification(token);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid verification token' },
        { status: 400 }
      );
    }
    console.error('Verify email error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const token = new URL(request.url).searchParams.get('token') || '';
    const parsed = verifySchema.safeParse({ token });
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid verification token' }, { status: 400 });
    }
    return handleVerification(parsed.data.token);
  } catch (error) {
    console.error('Verify email GET error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
