import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { encryptToken } from '@/lib/crypto';
import { GMAIL_SEND_SCOPE, sendEmailViaGmail } from '@/lib/google-gmail';

const mockGetServerSession = vi.fn();

vi.mock('next-auth', () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));

import { POST as startGoogleAuth, DELETE as disconnectGoogleAuth } from '@/app/api/google/auth/route';
import { GET as googleCallback } from '@/app/api/google/callback/route';

describe('Google OAuth & Official Gmail API v1 Integration', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      NEXTAUTH_SECRET: 'test-nextauth-secret-32-chars-minimum-ok',
      GOOGLE_CLIENT_ID: 'google-client-id.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'google-client-secret-xyz',
      GOOGLE_REDIRECT_URI: 'http://localhost:3001/api/google/callback',
      APP_URL: 'http://localhost:3001',
    };
    mockGetServerSession.mockResolvedValue({
      user: {
        id: 'user_admin_1',
        name: 'Founder Alex',
        email: 'alex@gmail.com',
      },
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('POST /api/google/auth validates session, checks config, stores OAuthState, and returns Google OAuth URL', async () => {
    mockGetServerSession.mockResolvedValueOnce(null);
    const unauthRes = await startGoogleAuth(
      new NextRequest('http://localhost:3001/api/google/auth', { method: 'POST', body: '{}' })
    );
    expect(unauthRes.status).toBe(401);

    process.env.GOOGLE_CLIENT_ID = '';
    const missingCfgRes = await startGoogleAuth(
      new NextRequest('http://localhost:3001/api/google/auth', { method: 'POST', body: '{}' })
    );
    expect(missingCfgRes.status).toBe(503);

    process.env.GOOGLE_CLIENT_ID = 'google-client-id.apps.googleusercontent.com';
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValueOnce({
      id: 'wm_1',
      workspaceId: 'ws_1',
      userId: 'user_admin_1',
      role: 'ADMIN',
      permissions: '{}',
    } as never);
    vi.mocked(prisma.oAuthState.deleteMany).mockResolvedValueOnce({ count: 0 });
    vi.mocked(prisma.oAuthState.create).mockResolvedValueOnce({ id: 'st_1' } as never);

    const res = await startGoogleAuth(
      new NextRequest('http://localhost:3001/api/google/auth', {
        method: 'POST',
        body: JSON.stringify({ workspaceId: 'ws_1', redirectPath: '/dashboard/ws_1/team' }),
      })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.state).toMatch(/^[a-f0-9]{64}$/);
    const authUrl = new URL(json.authUrl);
    expect(authUrl.origin + authUrl.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(authUrl.searchParams.get('scope')).toContain(GMAIL_SEND_SCOPE);
    expect(authUrl.searchParams.get('access_type')).toBe('offline');
    expect(authUrl.searchParams.get('prompt')).toBe('consent');
    expect(authUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3001/api/google/callback');
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('GET /api/google/callback validates state, rejects missing gmail.send scope, and stores encrypted tokens', async () => {
    // Reject forged/invalid state
    vi.mocked(prisma.oAuthState.findUnique).mockResolvedValueOnce(null);
    const badStateRes = await googleCallback(
      new NextRequest('http://localhost:3001/api/google/callback?code=abc&state=forged')
    );
    expect(badStateRes.status).toBe(307);
    expect(badStateRes.headers.get('location')).toContain('gmailError=');

    // Reject if gmail.send scope not granted
    vi.mocked(prisma.oAuthState.findUnique).mockResolvedValueOnce({
      id: 'st_1',
      state: 'valid_state_hex',
      workspaceId: 'ws_1',
      userId: 'user_admin_1',
      platform: 'GMAIL',
      codeVerifier: 'pkce_verifier_123',
      redirectPath: '/dashboard/ws_1/team',
      expiresAt: new Date(Date.now() + 60_000),
    } as never);
    vi.mocked(prisma.oAuthState.delete).mockResolvedValueOnce({ id: 'st_1' } as never);
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'ya29.no-send-scope',
        scope: 'openid email',
        expires_in: 3600,
      }),
    } as Response);

    const noScopeRes = await googleCallback(
      new NextRequest('http://localhost:3001/api/google/callback?code=code_1&state=valid_state_hex')
    );
    expect(noScopeRes.status).toBe(307);
    expect(noScopeRes.headers.get('location')).toContain('gmailError=');
    expect(prisma.gmailConnection.upsert).not.toHaveBeenCalled();

    // Valid exchange with id_token email + refresh_token encrypts tokens at rest
    const fakeJwtPayload = Buffer.from(JSON.stringify({ email: 'Founder.Gmail@gmail.com' })).toString('base64url');
    const fakeIdToken = `header.${fakeJwtPayload}.sig`;

    vi.mocked(prisma.oAuthState.findUnique).mockResolvedValueOnce({
      id: 'st_2',
      state: 'valid_state_2',
      workspaceId: 'ws_1',
      userId: 'user_admin_1',
      platform: 'GMAIL',
      codeVerifier: 'pkce_verifier_123',
      redirectPath: '/dashboard/ws_1/team',
      expiresAt: new Date(Date.now() + 60_000),
    } as never);
    vi.mocked(prisma.oAuthState.delete).mockResolvedValueOnce({ id: 'st_2' } as never);
    vi.mocked(prisma.gmailConnection.findUnique).mockResolvedValueOnce(null);
    vi.mocked(prisma.gmailConnection.upsert).mockResolvedValueOnce({ id: 'gc_1' } as never);
    vi.mocked(prisma.activityLog.create).mockResolvedValueOnce({ id: 'log_1' } as never);

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'ya29.real-access-token',
        refresh_token: '1//real-refresh-token',
        expires_in: 3600,
        scope: `${GMAIL_SEND_SCOPE} openid email`,
        id_token: fakeIdToken,
      }),
    } as Response);

    const okRes = await googleCallback(
      new NextRequest('http://localhost:3001/api/google/callback?code=good_code&state=valid_state_2')
    );
    expect(okRes.status).toBe(307);
    expect(okRes.headers.get('location')).toContain('gmailConnected=1');
    expect(okRes.headers.get('location')).toContain('gmailEmail=founder.gmail%40gmail.com');

    const upsertCall = vi.mocked(prisma.gmailConnection.upsert).mock.calls[0][0];
    expect(upsertCall.create.email).toBe('founder.gmail@gmail.com');
    expect(upsertCall.create.accessToken).toMatch(/^enc:v1:/);
    expect(upsertCall.create.accessToken).not.toContain('ya29.real-access-token');
    expect(upsertCall.create.refreshToken).toMatch(/^enc:v1:/);
  });

  it('sendEmailViaGmail refreshes expired OAuth token and handles revoked Google access', async () => {
    vi.mocked(prisma.gmailConnection.findUnique).mockResolvedValueOnce({
      id: 'gc_1',
      userId: 'user_admin_1',
      email: 'alex@gmail.com',
      accessToken: encryptToken('ya29.expired-token'),
      refreshToken: encryptToken('1//valid-refresh-token'),
      tokenExpiresAt: new Date(Date.now() - 60_000),
      scope: GMAIL_SEND_SCOPE,
      status: 'CONNECTED',
    } as never);
    vi.mocked(prisma.gmailConnection.update).mockResolvedValue({ id: 'gc_1' } as never);

    const fetchMock = vi
      .fn()
      // 1. Refresh token call
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'ya29.fresh-token',
          expires_in: 3600,
        }),
      } as Response)
      // 2. Gmail API send call
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'gmail_msg_123', threadId: 'thr_1' }),
      } as Response);
    global.fetch = fetchMock;

    const sendRes = await sendEmailViaGmail({
      userId: 'user_admin_1',
      senderName: 'Founder Alex',
      to: 'priya@example.com',
      subject: 'Invite to Unify',
      text: 'Hello',
      html: '<p>Hello</p>',
    });

    expect(sendRes.sent).toBe(true);
    if (sendRes.sent) {
      expect(sendRes.messageId).toBe('gmail_msg_123');
      expect(sendRes.fromEmail).toBe('alex@gmail.com');
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
    );
    const bodySent = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body));
    const decodedMime = Buffer.from(bodySent.raw, 'base64url').toString('utf8');
    expect(decodedMime).toContain('To: priya@example.com');
    expect(decodedMime).toContain('From: "Founder Alex" <alex@gmail.com>');

    // Revoked refresh token marks connection REVOKED
    vi.mocked(prisma.gmailConnection.findUnique).mockResolvedValueOnce({
      id: 'gc_1',
      userId: 'user_admin_1',
      email: 'alex@gmail.com',
      accessToken: encryptToken('ya29.expired-token'),
      refreshToken: encryptToken('1//revoked-refresh-token'),
      tokenExpiresAt: new Date(Date.now() - 60_000),
      scope: GMAIL_SEND_SCOPE,
      status: 'CONNECTED',
    } as never);
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        error: 'invalid_grant',
        error_description: 'Token has been expired or revoked.',
      }),
    } as Response);

    const revokedRes = await sendEmailViaGmail({
      userId: 'user_admin_1',
      to: 'priya@example.com',
      subject: 'Invite',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(revokedRes.sent).toBe(false);
    if (!revokedRes.sent) {
      expect(revokedRes.authErrorCode).toBe('REVOKED');
    }

    // Disconnect revokes token
    vi.mocked(prisma.gmailConnection.findUnique).mockResolvedValueOnce({
      id: 'gc_1',
      userId: 'user_admin_1',
      email: 'alex@gmail.com',
      accessToken: encryptToken('ya29.tok'),
      refreshToken: encryptToken('1//ref'),
    } as never);
    global.fetch = vi.fn().mockResolvedValueOnce({ ok: true } as Response);
    const delRes = await disconnectGoogleAuth();
    expect(delRes.status).toBe(200);
  });
});
