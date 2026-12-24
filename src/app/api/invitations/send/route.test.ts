import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { encryptToken } from '@/lib/crypto';
import { GMAIL_SEND_SCOPE } from '@/lib/google-gmail';

const mockFetch = vi.fn();
const mockGetServerSession = vi.fn();

vi.mock('next-auth', () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));

import { POST as sendInvitePost } from '@/app/api/invitations/send/route';
import { POST as revokeInvitePost } from '@/app/api/invitations/revoke/route';
import { POST as resendInvitePost } from '@/app/api/workspaces/[id]/invitations/[invitationId]/route';
import {
  GET as getInviteByToken,
  POST as actOnInviteByToken,
} from '@/app/api/invitations/[token]/route';

function decodeGmailHtml(callArgs: unknown[]): string {
  const init = callArgs[1] as { body?: string };
  const payload = JSON.parse(String(init.body || '{}')) as { raw: string };
  const mime = Buffer.from(payload.raw, 'base64url').toString('utf8');
  const htmlMatch = mime.match(/Content-Type: text\/html; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n([^\r\n]+)/);
  if (!htmlMatch) throw new Error('HTML MIME part missing');
  return Buffer.from(htmlMatch[1], 'base64').toString('utf8');
}

describe('Gmail API Team Invitation Workflow', () => {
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

    mockGetServerSession.mockResolvedValue({
      user: {
        id: 'admin_1',
        name: 'Founder Alex',
        email: 'alex@unify.example',
      },
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('POST /api/invitations/send returns 401 when unauthenticated', async () => {
    mockGetServerSession.mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost:3001/api/invitations/send', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: 'ws_1',
        email: 'priya@example.com',
        role: 'MARKETING_COLLABORATOR',
      }),
    });

    const res = await sendInvitePost(req);
    expect(res.status).toBe(401);
  });

  it('POST /api/invitations/send returns 403 if member lacks manageMembers permission', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'm_creator',
      workspaceId: 'ws_1',
      userId: 'admin_1',
      role: 'CONTENT_CREATOR',
      permissions: '{}',
    } as never);
    vi.mocked(prisma.workspace.findUnique).mockResolvedValue({ ownerId: 'someone_else' } as never);

    const req = new NextRequest('http://localhost:3001/api/invitations/send', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: 'ws_1',
        email: 'priya@example.com',
        role: 'TEAM_MEMBER',
      }),
    });

    const res = await sendInvitePost(req);
    expect(res.status).toBe(403);
  });

  it('POST /api/invitations/send rejects invalid emails with 400', async () => {
    const req = new NextRequest('http://localhost:3001/api/invitations/send', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: 'ws_1',
        email: 'not-an-email',
        role: 'ADMIN',
      }),
    });

    const res = await sendInvitePost(req);
    expect(res.status).toBe(400);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('POST /api/invitations/send blocks duplicate pending invitations with 409', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'm_admin',
      workspaceId: 'ws_1',
      userId: 'admin_1',
      role: 'ADMIN',
      permissions: '{}',
    } as never);
    vi.mocked(prisma.workspaceMember.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.workspaceInvitation.updateMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.workspaceInvitation.findFirst).mockResolvedValue({
      id: 'inv_existing',
      status: 'PENDING',
    } as never);

    const req = new NextRequest('http://localhost:3001/api/invitations/send', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: 'ws_1',
        email: 'priya@example.com',
        role: 'MARKETING_COLLABORATOR',
      }),
    });

    const res = await sendInvitePost(req);
    expect(res.status).toBe(409);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('POST /api/invitations/send rolls back invitation and sets requiresGmailAuth when Gmail is disconnected or fails', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'm_admin',
      workspaceId: 'ws_1',
      userId: 'admin_1',
      role: 'ADMIN',
      permissions: '{}',
    } as never);
    vi.mocked(prisma.workspaceMember.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.workspaceInvitation.updateMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.workspaceInvitation.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.workspaceInvitation.create).mockResolvedValue({
      id: 'inv_temp',
      workspaceId: 'ws_1',
      email: 'priya@example.com',
      recipientName: 'Priya',
      message: 'Welcome aboard!',
      role: 'MARKETING_MANAGER',
      permissions: '{}',
      token: 'tok_temp',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 86400000),
      sender: { id: 'admin_1', name: 'Founder Alex', email: 'alex@unify.example', image: null },
      workspace: { id: 'ws_1', name: 'Growth Studio' },
    } as never);
    vi.mocked(prisma.workspaceInvitation.delete).mockResolvedValue({ id: 'inv_temp' } as never);
    vi.mocked(prisma.gmailConnection.findUnique).mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost:3001/api/invitations/send', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: 'ws_1',
        email: 'priya@example.com',
        recipientName: 'Priya',
        role: 'MARKETING_COLLABORATOR',
        message: 'Welcome aboard!',
      }),
    });

    const res = await sendInvitePost(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.requiresGmailAuth).toBe(true);
    expect(prisma.workspaceInvitation.delete).toHaveBeenCalledWith({ where: { id: 'inv_temp' } });
  });

  it('POST /api/invitations/send creates crypto token, normalizes role, and sends personalized Gmail API v1 email', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'm_admin',
      workspaceId: 'ws_1',
      userId: 'admin_1',
      role: 'ADMIN',
      permissions: '{}',
    } as never);
    vi.mocked(prisma.workspaceMember.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.workspaceInvitation.updateMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.workspaceInvitation.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.workspaceInvitation.create).mockImplementation((async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'inv_123',
      ...data,
      status: 'PENDING',
      sender: { id: 'admin_1', name: 'Founder Alex', email: 'alex@unify.example', image: null },
      workspace: { id: 'ws_1', name: 'Growth Studio' },
    })) as never);
    vi.mocked(prisma.gmailConnection.findUnique).mockResolvedValue({
      id: 'gc_1',
      userId: 'admin_1',
      email: 'alex.gmail@gmail.com',
      accessToken: encryptToken('ya29.valid-token'),
      refreshToken: encryptToken('1//valid-refresh'),
      tokenExpiresAt: new Date(Date.now() + 3_600_000),
      scope: GMAIL_SEND_SCOPE,
      status: 'CONNECTED',
    } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.activityLog.create).mockResolvedValue({ id: 'log_1' } as never);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: 'gmail_msg_99', threadId: 'thr_99' }),
    } as Response);

    const req = new NextRequest('http://localhost:3001/api/invitations/send', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: 'ws_1',
        email: '  Priya@Example.COM ',
        recipientName: 'Priya Sharma',
        role: 'CO_FOUNDER',
        message: 'Excited to build together!',
      }),
    });

    const res = await sendInvitePost(req);
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.emailSent).toBe(true);
    expect(json.messageId).toBe('gmail_msg_99');
    expect(json.sentFromGmail).toBe('alex.gmail@gmail.com');
    expect(json.role).toBe('ADMIN');
    expect(json.token).toMatch(/^[a-f0-9]{64}$/);
    expect(json.invitationUrl).toBe(`http://localhost:3001/invite/${json.token}`);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
    );
    const decodedHtml = decodeGmailHtml(mockFetch.mock.calls[0]);
    expect(decodedHtml).toContain('Hi <strong>Priya Sharma</strong>,');
    expect(decodedHtml).toContain('alex@unify.example');
    expect(decodedHtml).toContain('Excited to build together!');
    expect(decodedHtml).toContain('Accept Invitation');
    expect(decodedHtml).toContain('Email Verification Code');
    expect(decodedHtml).toContain(`/invite/${json.token}`);
    expect(json.otpHash).toBeUndefined();
    expect(json.otp).toBeUndefined();

    // Second send produces a distinct 6-digit OTP
    const firstOtpMatch = decodedHtml.match(/>\s*(\d{6})\s*<\/span>/);
    expect(firstOtpMatch).not.toBeNull();
    const firstOtp = firstOtpMatch![1];

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: 'gmail_msg_100', threadId: 'thr_100' }),
    } as Response);
    const req2 = new NextRequest('http://localhost:3001/api/invitations/send', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: 'ws_1',
        email: 'second@example.com',
        role: 'REVIEWER',
      }),
    });
    const res2 = await sendInvitePost(req2);
    expect(res2.status).toBe(201);
    const decodedHtml2 = decodeGmailHtml(mockFetch.mock.calls[1]);
    const secondOtpMatch = decodedHtml2.match(/>\s*(\d{6})\s*<\/span>/);
    expect(secondOtpMatch).not.toBeNull();
    expect(secondOtpMatch![1]).not.toBe(firstOtp);
  });

  it('POST /api/workspaces/[id]/invitations/[invitationId] resends via Gmail and POST /api/invitations/revoke revokes', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'm_admin',
      workspaceId: 'ws_1',
      userId: 'admin_1',
      role: 'ADMIN',
      permissions: '{}',
    } as never);
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValue({
      id: 'inv_123',
      workspaceId: 'ws_1',
      email: 'priya@example.com',
      recipientName: 'Priya',
      message: 'Please join',
      role: 'REVIEWER',
      permissions: '{}',
      status: 'EXPIRED',
      token: 'old_token',
      workspace: { name: 'Growth Studio' },
    } as never);
    vi.mocked(prisma.gmailConnection.findUnique).mockResolvedValueOnce({
      id: 'gc_1',
      userId: 'admin_1',
      email: 'alex.gmail@gmail.com',
      accessToken: encryptToken('ya29.valid-token'),
      refreshToken: encryptToken('1//valid-refresh'),
      tokenExpiresAt: new Date(Date.now() + 3_600_000),
      scope: GMAIL_SEND_SCOPE,
      status: 'CONNECTED',
    } as never);
    vi.mocked(prisma.workspaceInvitation.update).mockResolvedValue({
      id: 'inv_123',
      status: 'PENDING',
    } as never);
    vi.mocked(prisma.activityLog.create).mockResolvedValue({ id: 'log_2' } as never);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: 'gmail_resend_1', threadId: 'thr_r1' }),
    } as Response);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws_1/invitations/inv_123', {
      method: 'POST',
    });

    const res = await resendInvitePost(req, {
      params: Promise.resolve({ id: 'ws_1', invitationId: 'inv_123' }),
    });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.emailSent).toBe(true);
    expect(json.messageId).toBe('gmail_resend_1');

    // Revoke via POST /api/invitations/revoke
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_123',
      workspaceId: 'ws_1',
      email: 'priya@example.com',
      status: 'PENDING',
    } as never);
    const revokeRes = await revokeInvitePost(
      new NextRequest('http://localhost:3001/api/invitations/revoke', {
        method: 'POST',
        body: JSON.stringify({ workspaceId: 'ws_1', invitationId: 'inv_123' }),
      })
    );
    const revokeJson = await revokeRes.json();
    expect(revokeRes.status).toBe(200);
    expect(revokeJson.status).toBe('REVOKED');
  });

  it('GET and POST /api/invitations/[token] enforces email match, expires old tokens, and prevents reuse', async () => {
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_expired',
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 60_000),
      permissions: '{}',
      workspace: { id: 'ws_1', name: 'Growth Studio', slug: 'growth-studio' },
      sender: { id: 'admin_1', name: 'Founder Alex', email: 'alex@unify.example', image: null },
    } as never);
    vi.mocked(prisma.workspaceInvitation.update).mockResolvedValueOnce({ id: 'inv_expired', status: 'EXPIRED' } as never);

    const expiredRes = await getInviteByToken(
      new NextRequest('http://localhost:3001/api/invitations/expired_tok'),
      { params: Promise.resolve({ token: 'expired_tok' }) }
    );
    expect(expiredRes.status).toBe(400);
    expect(prisma.workspaceInvitation.update).toHaveBeenCalledWith({
      where: { id: 'inv_expired' },
      data: { status: 'EXPIRED' },
    });

    // Email mismatch check
    mockGetServerSession.mockResolvedValueOnce({
      user: { id: 'wrong_user', name: 'Wrong', email: 'wrong@example.com' },
    });
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_123',
      workspaceId: 'ws_1',
      email: 'priya@example.com',
      role: 'MARKETING_MANAGER',
      permissions: '{}',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 86400000),
      workspace: { id: 'ws_1', name: 'Growth Studio' },
    } as never);

    const mismatchRes = await actOnInviteByToken(
      new NextRequest('http://localhost:3001/api/invitations/good_tok', {
        method: 'POST',
        body: JSON.stringify({ action: 'accept' }),
      }),
      { params: Promise.resolve({ token: 'good_tok' }) }
    );
    expect(mismatchRes.status).toBe(403);

    // Unverified OTP cannot accept invitation (403)
    mockGetServerSession.mockResolvedValueOnce({
      user: { id: 'priya_1', name: 'Priya', email: 'priya@example.com' },
    });
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_123',
      workspaceId: 'ws_1',
      email: 'priya@example.com',
      role: 'MARKETING_MANAGER',
      permissions: '{}',
      status: 'PENDING',
      otpVerified: false,
      expiresAt: new Date(Date.now() + 86400000),
      senderId: 'admin_1',
      workspace: { id: 'ws_1', name: 'Growth Studio' },
    } as never);

    const unverifiedRes = await actOnInviteByToken(
      new NextRequest('http://localhost:3001/api/invitations/good_tok', {
        method: 'POST',
        body: JSON.stringify({ action: 'accept' }),
      }),
      { params: Promise.resolve({ token: 'good_tok' }) }
    );
    expect(unverifiedRes.status).toBe(403);
    const unverifiedJson = await unverifiedRes.json();
    expect(unverifiedJson.requiresOtp).toBe(true);

    // Concurrent/single-use race returns 409
    mockGetServerSession.mockResolvedValueOnce({
      user: { id: 'priya_1', name: 'Priya', email: 'priya@example.com' },
    });
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_123',
      workspaceId: 'ws_1',
      email: 'priya@example.com',
      role: 'MARKETING_MANAGER',
      permissions: '{}',
      status: 'PENDING',
      otpVerified: true,
      expiresAt: new Date(Date.now() + 86400000),
      senderId: 'admin_1',
      workspace: { id: 'ws_1', name: 'Growth Studio' },
    } as never);
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValueOnce(null);
    vi.mocked(prisma.workspaceInvitation.updateMany).mockResolvedValueOnce({ count: 0 });

    const reuseRes = await actOnInviteByToken(
      new NextRequest('http://localhost:3001/api/invitations/good_tok', {
        method: 'POST',
        body: JSON.stringify({ action: 'accept' }),
      }),
      { params: Promise.resolve({ token: 'good_tok' }) }
    );
    expect(reuseRes.status).toBe(409);

    // Valid accept adds member and returns 200
    mockGetServerSession.mockResolvedValueOnce({
      user: { id: 'priya_1', name: 'Priya', email: 'priya@example.com' },
    });
    vi.mocked(prisma.workspaceInvitation.findUnique).mockResolvedValueOnce({
      id: 'inv_123',
      workspaceId: 'ws_1',
      email: 'priya@example.com',
      role: 'MARKETING_MANAGER',
      permissions: '{}',
      status: 'PENDING',
      otpVerified: true,
      otpVerifiedAt: new Date(),
      expiresAt: new Date(Date.now() + 86400000),
      senderId: 'admin_1',
      workspace: { id: 'ws_1', name: 'Growth Studio' },
    } as never);
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValueOnce(null);
    vi.mocked(prisma.workspaceInvitation.updateMany).mockResolvedValueOnce({ count: 1 });
    vi.mocked(prisma.workspaceMember.create).mockResolvedValueOnce({ id: 'wm_priya' } as never);
    vi.mocked(prisma.user.updateMany).mockResolvedValueOnce({ count: 1 });
    vi.mocked(prisma.activityLog.create).mockResolvedValue({ id: 'log_join' } as never);
    vi.mocked(prisma.workspaceMember.findMany).mockResolvedValueOnce([] as never);
    vi.mocked(prisma.notification.create).mockResolvedValue({ id: 'notif_1' } as never);

    const okRes = await actOnInviteByToken(
      new NextRequest('http://localhost:3001/api/invitations/good_tok', {
        method: 'POST',
        body: JSON.stringify({ action: 'accept' }),
      }),
      { params: Promise.resolve({ token: 'good_tok' }) }
    );
    const okJson = await okRes.json();

    expect(okRes.status).toBe(200);
    expect(okJson.success).toBe(true);
    expect(prisma.workspaceMember.create).toHaveBeenCalledWith({
      data: {
        workspaceId: 'ws_1',
        userId: 'priya_1',
        role: 'MARKETING_MANAGER',
        permissions: '{}',
      },
    });
  });
});
