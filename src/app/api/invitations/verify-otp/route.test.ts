import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { encryptToken } from '@/lib/crypto';
import { GMAIL_SEND_SCOPE } from '@/lib/google-gmail';
import { hashInvitationOtp } from '@/lib/invitations';

const mockFetch = vi.fn();

import { POST as verifyOtpPost } from '@/app/api/invitations/verify-otp/route';
import { POST as resendOtpPost } from '@/app/api/invitations/resend-otp/route';

describe('Invitation Email OTP Verification & Resend', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = mockFetch;
    process.env = {
      ...originalEnv,
      NEXTAUTH_SECRET: 'test-nextauth-secret-32-chars-minimum-ok',
      GOOGLE_CLIENT_ID: 'google-cid.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'google-csecret',
      APP_URL: 'http://localhost:3001',
    };
    const globalForRl = globalThis as unknown as { rateLimitStore?: Map<string, unknown> };
    globalForRl.rateLimitStore?.clear();
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('verifies correct 6-digit OTP, clears otpHash, marks emailVerified, and never exposes OTP/hash', async () => {
    const validOtp = '482913';
    const otpHash = hashInvitationOtp('inv_1', 'priya@example.com', validOtp);

    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_1',
      email: 'priya@example.com',
      role: 'CONTENT_CREATOR',
      status: 'PENDING',
      otpHash,
      otpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
      otpVerified: false,
      otpAttempts: 0,
      expiresAt: new Date(Date.now() + 86_400_000),
      workspace: { id: 'ws_1', name: 'Growth Studio', slug: 'growth-studio' },
    } as never);
    vi.mocked(prisma.workspaceInvitation.updateMany).mockResolvedValueOnce({ count: 1 });
    vi.mocked(prisma.user.updateMany).mockResolvedValueOnce({ count: 1 });

    const req = new NextRequest('http://localhost:3001/api/invitations/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ token: 'tok_valid', otp: validOtp }),
    });

    const res = await verifyOtpPost(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.verified).toBe(true);
    expect(json.emailVerified).toBe(true);
    expect(json.maskedEmail).toBe('p***a@example.com');
    expect(json.otp).toBeUndefined();
    expect(json.otpHash).toBeUndefined();

    expect(prisma.workspaceInvitation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          otpVerified: true,
          otpHash: null,
          otpAttempts: 0,
        }),
      })
    );
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { email: 'priya@example.com', emailVerified: null },
      data: { emailVerified: expect.any(Date) },
    });
  });

  it('increments otpAttempts on incorrect OTP and locks after 5 failed attempts', async () => {
    const otpHash = hashInvitationOtp('inv_2', 'priya@example.com', '123456');

    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_2',
      email: 'priya@example.com',
      status: 'PENDING',
      otpHash,
      otpExpiresAt: new Date(Date.now() + 300_000),
      otpVerified: false,
      otpAttempts: 1,
      expiresAt: new Date(Date.now() + 86_400_000),
      workspace: { id: 'ws_1', name: 'Growth Studio', slug: 'growth-studio' },
    } as never);
    vi.mocked(prisma.workspaceInvitation.update).mockResolvedValueOnce({ otpAttempts: 2 } as never);

    const wrongRes = await verifyOtpPost(
      new NextRequest('http://localhost:3001/api/invitations/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ token: 'tok_attempts', otp: '999999' }),
      })
    );
    const wrongJson = await wrongRes.json();

    expect(wrongRes.status).toBe(400);
    expect(wrongJson.remainingAttempts).toBe(3);

    // 5th failed attempt hits limit
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_2',
      email: 'priya@example.com',
      status: 'PENDING',
      otpHash,
      otpExpiresAt: new Date(Date.now() + 300_000),
      otpVerified: false,
      otpAttempts: 5,
      expiresAt: new Date(Date.now() + 86_400_000),
      workspace: { id: 'ws_1', name: 'Growth Studio', slug: 'growth-studio' },
    } as never);

    const lockedRes = await verifyOtpPost(
      new NextRequest('http://localhost:3001/api/invitations/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ token: 'tok_attempts', otp: '123456' }),
      })
    );
    expect(lockedRes.status).toBe(429);
  });

  it('rejects expired OTP with 400 and otpExpired=true', async () => {
    const otpHash = hashInvitationOtp('inv_exp', 'priya@example.com', '123456');

    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_exp',
      email: 'priya@example.com',
      status: 'PENDING',
      otpHash,
      otpExpiresAt: new Date(Date.now() - 10_000),
      otpVerified: false,
      otpAttempts: 0,
      expiresAt: new Date(Date.now() + 86_400_000),
      workspace: { id: 'ws_1', name: 'Growth Studio', slug: 'growth-studio' },
    } as never);

    const res = await verifyOtpPost(
      new NextRequest('http://localhost:3001/api/invitations/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ token: 'tok_exp', otp: '123456' }),
      })
    );
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.otpExpired).toBe(true);
  });

  it('prevents OTP reuse after verification or concurrent consumption (409)', async () => {
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_used',
      email: 'priya@example.com',
      status: 'PENDING',
      otpHash: null,
      otpExpiresAt: new Date(Date.now() + 300_000),
      otpVerified: true,
      otpAttempts: 0,
      expiresAt: new Date(Date.now() + 86_400_000),
      workspace: { id: 'ws_1', name: 'Growth Studio', slug: 'growth-studio' },
    } as never);

    const reusedRes = await verifyOtpPost(
      new NextRequest('http://localhost:3001/api/invitations/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ token: 'tok_used', otp: '123456' }),
      })
    );
    expect(reusedRes.status).toBe(409);
  });

  it('rejects invalid token (404) and already accepted invitation (400)', async () => {
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce(null);
    const notFoundRes = await verifyOtpPost(
      new NextRequest('http://localhost:3001/api/invitations/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ token: 'tok_missing', otp: '123456' }),
      })
    );
    expect(notFoundRes.status).toBe(404);

    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_acc',
      status: 'ACCEPTED',
    } as never);
    const acceptedRes = await verifyOtpPost(
      new NextRequest('http://localhost:3001/api/invitations/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ token: 'tok_accepted', otp: '123456' }),
      })
    );
    expect(acceptedRes.status).toBe(400);
  });

  it('POST /api/invitations/resend-otp enforces cooldown, issues a new OTP, and invalidates old hash', async () => {
    // Active cooldown -> 429
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_resend',
      token: 'tok_resend',
      email: 'priya@example.com',
      recipientName: 'Priya',
      message: null,
      role: 'REVIEWER',
      permissions: '{}',
      status: 'PENDING',
      otpVerified: false,
      otpSentAt: new Date(Date.now() - 10_000),
      expiresAt: new Date(Date.now() + 86_400_000),
      workspace: { id: 'ws_1', name: 'Growth Studio' },
      sender: { name: 'Founder', email: 'founder@example.com' },
    } as never);

    const cdRes = await resendOtpPost(
      new NextRequest('http://localhost:3001/api/invitations/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ token: 'tok_resend' }),
      })
    );
    expect(cdRes.status).toBe(429);

    // After cooldown -> issues new OTP and overwrites otpHash
    const oldOtpHash = hashInvitationOtp('inv_resend', 'priya@example.com', '000000');
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_resend',
      token: 'tok_resend',
      email: 'priya@example.com',
      recipientName: 'Priya',
      message: null,
      role: 'REVIEWER',
      permissions: '{}',
      status: 'PENDING',
      otpHash: oldOtpHash,
      otpVerified: false,
      otpSentAt: new Date(Date.now() - 90_000),
      senderId: 'founder_1',
      expiresAt: new Date(Date.now() + 86_400_000),
      workspace: { id: 'ws_1', name: 'Growth Studio' },
      sender: { name: 'Founder', email: 'founder@example.com' },
    } as never);
    vi.mocked(prisma.gmailConnection.findUnique).mockResolvedValueOnce({
      id: 'gc_1',
      userId: 'founder_1',
      email: 'founder@gmail.com',
      accessToken: encryptToken('ya29.valid'),
      refreshToken: encryptToken('1//ref'),
      tokenExpiresAt: new Date(Date.now() + 3_600_000),
      scope: GMAIL_SEND_SCOPE,
      status: 'CONNECTED',
    } as never);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: 'gmail_new_otp', threadId: 'thr_otp' }),
    } as Response);
    vi.mocked(prisma.workspaceInvitation.update).mockResolvedValueOnce({ id: 'inv_resend' } as never);

    const okRes = await resendOtpPost(
      new NextRequest('http://localhost:3001/api/invitations/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ token: 'tok_resend' }),
      })
    );
    const okJson = await okRes.json();

    expect(okRes.status).toBe(200);
    expect(okJson.sent).toBe(true);
    expect(okJson.otp).toBeUndefined();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const updateCall = vi.mocked(prisma.workspaceInvitation.update).mock.calls[0][0];
    expect(updateCall.data.otpAttempts).toBe(0);
    expect(updateCall.data.otpHash).toBeTruthy();
    expect(updateCall.data.otpHash).not.toBe(oldOtpHash);
  });
});
