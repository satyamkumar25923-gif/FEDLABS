import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

const mockSend = vi.fn();

vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function () {
    return {
      emails: {
        send: mockSend,
      },
    };
  }),
}));

import { POST as emailSignInPost } from '@/app/api/auth/email-signin/route';
import {
  consumeAuthToken,
  consumeEmailSignInCode,
  hashToken,
  issueEmailSignInCredentials,
} from '@/lib/tokens';
import { authorizeEmailOtp } from '@/lib/auth';

describe('Email ID Sign-In (OTP + Magic Link)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      RESEND_API_KEY: 're_test_valid_key_123',
      EMAIL_FROM: 'Unify <onboarding@resend.dev>',
      NEXTAUTH_URL: 'http://localhost:3001',
    };
    const globalForEmail = globalThis as unknown as { recentEmailSends?: Map<string, number> };
    globalForEmail.recentEmailSends?.clear();
    const globalForRl = globalThis as unknown as { rateLimitStore?: Map<string, unknown> };
    globalForRl.rateLimitStore?.clear();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('POST /api/auth/email-signin rejects invalid email with 400', async () => {
    const req = new NextRequest('http://localhost:3001/api/auth/email-signin', {
      method: 'POST',
      body: JSON.stringify({ email: 'not-an-email' }),
    });

    const res = await emailSignInPost(req);
    expect(res.status).toBe(400);
  });

  it('POST /api/auth/email-signin issues hashed OTP + link and emails via Resend', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'u-1',
      name: 'Soumya',
    } as never);
    vi.mocked(prisma.verificationToken.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.verificationToken.create).mockResolvedValue({
      identifier: 'signin-code:user@example.com',
      token: 'hashed',
      expires: new Date(),
    });
    mockSend.mockResolvedValue({ data: { id: 'resend_otp_1' }, error: null });

    const req = new NextRequest('http://localhost:3001/api/auth/email-signin', {
      method: 'POST',
      body: JSON.stringify({ email: '  USER@Example.com ' }),
    });

    const res = await emailSignInPost(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.sent).toBe(true);
    expect(data.email).toBe('user@example.com');
    expect(data.messageId).toBe('resend_otp_1');
    expect(prisma.verificationToken.create).toHaveBeenCalledTimes(2);
    expect(mockSend).toHaveBeenCalledTimes(1);
    const emailPayload = mockSend.mock.calls[0][0];
    expect(emailPayload.to).toEqual(['user@example.com']);
    expect(emailPayload.subject).toMatch(/Your sign-in code: \d{6}/);
  });

  it('POST /api/auth/email-signin surfaces Resend delivery error with 502', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.verificationToken.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.verificationToken.create).mockResolvedValue({} as never);
    mockSend.mockResolvedValue({
      data: null,
      error: { message: 'Domain verification required', name: 'validation_error' },
    });

    const req = new NextRequest('http://localhost:3001/api/auth/email-signin', {
      method: 'POST',
      body: JSON.stringify({ email: 'other@example.com' }),
    });

    const res = await emailSignInPost(req);
    const data = await res.json();
    expect(res.status).toBe(502);
    expect(data.sent).toBe(false);
    expect(data.error).toContain('Domain verification required');
  });

  it('email-otp provider authorizes new user with valid 6-digit OTP and marks emailVerified', async () => {
    vi.mocked(prisma.verificationToken.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.verificationToken.create).mockResolvedValue({} as never);
    const { code } = await issueEmailSignInCredentials('newuser@example.com', 600_000);

    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      identifier: 'signin-code:newuser@example.com',
      token: hashToken(`newuser@example.com:${code}`),
      expires: new Date(Date.now() + 60_000),
    });
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.user.create).mockResolvedValue({
      id: 'u-new',
      email: 'newuser@example.com',
      name: 'Newuser',
      image: null,
      emailVerified: new Date(),
    } as never);
    mockSend.mockResolvedValue({ data: { id: 'welcome_otp' }, error: null });

    const signedUser = await authorizeEmailOtp({
      email: 'newuser@example.com',
      code,
    });

    expect(signedUser).toEqual({
      id: 'u-new',
      email: 'newuser@example.com',
      name: 'Newuser',
      image: null,
    });
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'newuser@example.com',
          emailVerified: expect.any(Date),
        }),
      })
    );
  });

  it('consumeEmailSignInCode rejects expired codes and wrong email bindings', async () => {
    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      identifier: 'signin-code:someone@example.com',
      token: hashToken('other@example.com:123456'),
      expires: new Date(Date.now() + 60_000),
    });

    const wrongEmail = await consumeEmailSignInCode('other@example.com', '123456');
    expect(wrongEmail.valid).toBe(false);

    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      identifier: 'signin-code:someone@example.com',
      token: hashToken('someone@example.com:123456'),
      expires: new Date(Date.now() - 10_000),
    });
    vi.mocked(prisma.verificationToken.delete).mockResolvedValue({} as never);

    const expired = await consumeEmailSignInCode('someone@example.com', '123456');
    expect(expired.valid).toBe(false);
  });

  it('consumeAuthToken validates magic-link token and deletes single-use row', async () => {
    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      identifier: 'signin-link:founder@example.com',
      token: hashToken('a'.repeat(64)),
      expires: new Date(Date.now() + 60_000),
    });
    vi.mocked(prisma.verificationToken.delete).mockResolvedValue({} as never);

    const result = await consumeAuthToken('signin-link', 'a'.repeat(64));
    expect(result).toEqual({ valid: true, email: 'founder@example.com' });
    expect(prisma.verificationToken.delete).toHaveBeenCalledTimes(1);
  });
});
