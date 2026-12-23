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

import { POST as signupPost } from '@/app/api/auth/signup/route';
import { POST as verifyPost } from '@/app/api/auth/verify-email/route';
import { POST as resendVerifyPost } from '@/app/api/auth/resend-verification/route';
import { POST as forgotPost } from '@/app/api/auth/forgot-password/route';
import { POST as resetPost } from '@/app/api/auth/reset-password/route';
import { hashToken } from '@/lib/tokens';
import { createNotification } from '@/lib/auth-utils';

describe('Auth & Notification Email Flows', () => {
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

  it('signup creates user and sends both Welcome and Verification emails', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.user.create).mockResolvedValue({
      id: 'user_1',
      name: 'Rahul',
      email: 'rahul@example.com',
      emailVerified: null,
      createdAt: new Date(),
    } as never);
    vi.mocked(prisma.verificationToken.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.verificationToken.create).mockResolvedValue({
      identifier: 'verify:rahul@example.com',
      token: 'hashed',
      expires: new Date(),
    });
    mockSend
      .mockResolvedValueOnce({ data: { id: 'welcome_id' }, error: null })
      .mockResolvedValueOnce({ data: { id: 'verify_id' }, error: null });

    const req = new NextRequest('http://localhost:3001/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Rahul',
        email: 'Rahul@Example.com',
        password: 'StrongPassword123!',
      }),
    });

    const res = await signupPost(req);
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.user.email).toBe('rahul@example.com');
    expect(json.emailDelivery.welcome.sent).toBe(true);
    expect(json.emailDelivery.verification.sent).toBe(true);
    expect(mockSend).toHaveBeenCalledTimes(2);
  });

  it('signup rejects invalid email address with 400', async () => {
    const req = new NextRequest('http://localhost:3001/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Rahul',
        email: 'bad-email',
        password: 'StrongPassword123!',
      }),
    });

    const res = await signupPost(req);
    expect(res.status).toBe(400);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('verify-email validates hashed token, sets emailVerified, and consumes token', async () => {
    const rawToken = 'a'.repeat(64);
    const hashed = hashToken(rawToken);

    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      identifier: 'verify:rahul@example.com',
      token: hashed,
      expires: new Date(Date.now() + 60_000),
    });
    vi.mocked(prisma.verificationToken.delete).mockResolvedValue({
      identifier: 'verify:rahul@example.com',
      token: hashed,
      expires: new Date(),
    });
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user_1',
      email: 'rahul@example.com',
      emailVerified: null,
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({
      id: 'user_1',
      email: 'rahul@example.com',
      emailVerified: new Date(),
    } as never);

    const req = new NextRequest('http://localhost:3001/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: rawToken }),
    });

    const res = await verifyPost(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.verified).toBe(true);
    expect(prisma.verificationToken.delete).toHaveBeenCalledWith({
      where: { token: hashed },
    });
  });

  it('verify-email rejects expired tokens', async () => {
    const rawToken = 'b'.repeat(64);
    const hashed = hashToken(rawToken);

    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      identifier: 'verify:rahul@example.com',
      token: hashed,
      expires: new Date(Date.now() - 60_000),
    });
    vi.mocked(prisma.verificationToken.delete).mockResolvedValue({
      identifier: 'verify:rahul@example.com',
      token: hashed,
      expires: new Date(),
    });

    const req = new NextRequest('http://localhost:3001/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: rawToken }),
    });

    const res = await verifyPost(req);
    expect(res.status).toBe(400);
  });

  it('forgot-password sends reset email and reset-password updates passwordHash', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user_1',
      name: 'Rahul',
      email: 'rahul@example.com',
    } as never);
    vi.mocked(prisma.verificationToken.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.verificationToken.create).mockResolvedValue({
      identifier: 'reset:rahul@example.com',
      token: 'hashed',
      expires: new Date(),
    });
    mockSend.mockResolvedValue({ data: { id: 'reset_msg_1' }, error: null });

    const forgotReq = new NextRequest('http://localhost:3001/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: 'rahul@example.com' }),
    });
    const forgotRes = await forgotPost(forgotReq);
    const forgotJson = await forgotRes.json();

    expect(forgotRes.status).toBe(200);
    expect(forgotJson.sent).toBe(true);
    expect(mockSend).toHaveBeenCalledTimes(1);

    const rawResetToken = 'c'.repeat(64);
    const hashedReset = hashToken(rawResetToken);
    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      identifier: 'reset:rahul@example.com',
      token: hashedReset,
      expires: new Date(Date.now() + 60_000),
    });
    vi.mocked(prisma.verificationToken.delete).mockResolvedValue({
      identifier: 'reset:rahul@example.com',
      token: hashedReset,
      expires: new Date(),
    });
    vi.mocked(prisma.user.update).mockResolvedValue({
      id: 'user_1',
      email: 'rahul@example.com',
    } as never);

    const resetReq = new NextRequest('http://localhost:3001/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: rawResetToken, password: 'NewStrongPassword1!' }),
    });
    const resetRes = await resetPost(resetReq);
    const resetJson = await resetRes.json();

    expect(resetRes.status).toBe(200);
    expect(resetJson.success).toBe(true);
    expect(prisma.user.update).toHaveBeenCalled();
  });

  it('resend-verification handles Resend API errors with 502', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user_1',
      name: 'Rahul',
      email: 'rahul@example.com',
      emailVerified: null,
    } as never);
    vi.mocked(prisma.verificationToken.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.verificationToken.create).mockResolvedValue({
      identifier: 'verify:rahul@example.com',
      token: 'hashed',
      expires: new Date(),
    });
    mockSend.mockResolvedValue({
      data: null,
      error: { message: 'Resend rate limit exceeded' },
    });

    const req = new NextRequest('http://localhost:3001/api/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email: 'rahul@example.com' }),
    });
    const res = await resendVerifyPost(req);
    expect(res.status).toBe(502);
  });

  it('createNotification automatically dispatches a Resend notification email', async () => {
    vi.mocked(prisma.notification.create).mockResolvedValue({
      id: 'notif_1',
      workspaceId: 'ws_1',
      userId: 'user_1',
      type: 'POST_APPROVED',
      title: 'Post Approved',
      message: 'Your post was approved!',
      data: '{"postId":"post_1"}',
      read: false,
      createdAt: new Date(),
    });
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      email: 'creator@example.com',
      name: 'Creator',
    } as never);
    vi.mocked(prisma.workspace.findUnique).mockResolvedValue({
      name: 'FED Labs',
    } as never);
    mockSend.mockResolvedValue({ data: { id: 'notif_email_1' }, error: null });

    await createNotification({
      workspaceId: 'ws_1',
      userId: 'user_1',
      type: 'POST_APPROVED',
      title: 'Post Approved',
      message: 'Your post was approved!',
      data: { postId: 'post_1' },
    });

    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0].to).toEqual(['creator@example.com']);
    expect(mockSend.mock.calls[0][0].subject).toBe('[FED Labs] Post Approved');
  });
});
