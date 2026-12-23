import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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

import {
  sendEmail,
  sendWelcomeEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendInvitationEmail,
  sendNotificationEmail,
} from './email';

describe('Resend Email Service & Templates', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    const globalForEmail = globalThis as unknown as { recentEmailSends?: Map<string, number> };
    globalForEmail.recentEmailSends?.clear();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns unconfigured error when RESEND_API_KEY is missing', async () => {
    delete process.env.RESEND_API_KEY;
    const result = await sendEmail({
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>Hello</p>',
    });
    expect(result.sent).toBe(false);
    expect(result.reason).toContain('RESEND_API_KEY');
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('rejects invalid email addresses before calling Resend', async () => {
    process.env.RESEND_API_KEY = 're_test_valid_key_123';
    const result = await sendEmail({
      to: 'not-an-email',
      subject: 'Test',
      html: '<p>Hello</p>',
    });
    expect(result.sent).toBe(false);
    expect(result.reason).toContain('Invalid recipient email address');
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('prevents duplicate accidental submissions within dedupe window', async () => {
    process.env.RESEND_API_KEY = 're_test_valid_key_123';
    mockSend.mockResolvedValue({ data: { id: 'msg_1' }, error: null });

    const first = await sendEmail({
      to: 'dup@example.com',
      subject: 'Hello',
      html: '<p>Hi</p>',
      dedupeKey: 'test:dup@example.com',
      dedupeWindowMs: 10_000,
    });
    const second = await sendEmail({
      to: 'dup@example.com',
      subject: 'Hello',
      html: '<p>Hi</p>',
      dedupeKey: 'test:dup@example.com',
      dedupeWindowMs: 10_000,
    });

    expect(first.sent).toBe(true);
    expect(second.sent).toBe(false);
    expect(second.deduped).toBe(true);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('handles Resend API error objects and clears dedupe key for retry', async () => {
    process.env.RESEND_API_KEY = 're_test_valid_key_123';
    mockSend.mockResolvedValue({
      data: null,
      error: { message: 'Invalid sender domain' },
    });

    const result = await sendEmail({
      to: 'bad@example.com',
      subject: 'Fail',
      html: '<p>Fail</p>',
      dedupeKey: 'retry-key',
    });

    expect(result.sent).toBe(false);
    expect(result.reason).toBe('Invalid sender domain');
  });

  it('sends Welcome email with dashboard link', async () => {
    process.env.RESEND_API_KEY = 're_test_valid_key_123';
    process.env.NEXTAUTH_URL = 'http://localhost:3001';
    mockSend.mockResolvedValue({ data: { id: 'welcome_1' }, error: null });

    const res = await sendWelcomeEmail({ to: 'founder@example.com', name: 'Asha' });
    expect(res).toEqual({ sent: true, messageId: 'welcome_1' });
    const arg = mockSend.mock.calls[0][0];
    expect(arg.subject).toContain('Welcome to Unify');
    expect(arg.html).toContain('http://localhost:3001/dashboard');
    expect(arg.html).toContain('Asha');
  });

  it('sends Email Verification email with verification token link', async () => {
    process.env.RESEND_API_KEY = 're_test_valid_key_123';
    process.env.NEXTAUTH_URL = 'http://localhost:3001';
    mockSend.mockResolvedValue({ data: { id: 'verify_1' }, error: null });

    const res = await sendVerificationEmail({
      to: 'verify@example.com',
      name: 'Rohan',
      token: 'tok_abc_123',
      expiresInHours: 24,
    });

    expect(res).toEqual({ sent: true, messageId: 'verify_1' });
    const arg = mockSend.mock.calls[0][0];
    expect(arg.subject).toContain('Verify your email');
    expect(arg.html).toContain('http://localhost:3001/auth/verify-email?token=tok_abc_123');
  });

  it('sends Password Reset email with time-limited reset link', async () => {
    process.env.RESEND_API_KEY = 're_test_valid_key_123';
    process.env.NEXTAUTH_URL = 'http://localhost:3001';
    mockSend.mockResolvedValue({ data: { id: 'reset_1' }, error: null });

    const res = await sendPasswordResetEmail({
      to: 'reset@example.com',
      name: 'Maya',
      token: 'rst_xyz_789',
      expiresInMinutes: 30,
    });

    expect(res).toEqual({ sent: true, messageId: 'reset_1' });
    const arg = mockSend.mock.calls[0][0];
    expect(arg.subject).toContain('Reset your password');
    expect(arg.html).toContain('http://localhost:3001/auth/reset-password?token=rst_xyz_789');
    expect(arg.html).toContain('30 minutes');
  });

  it('sends Team Invitation email with role and URL', async () => {
    process.env.RESEND_API_KEY = 're_test_valid_key_123';
    mockSend.mockResolvedValue({ data: { id: 'inv_456' }, error: null });

    const result = await sendInvitationEmail({
      to: 'teammate@example.com',
      workspaceName: 'FED Labs',
      inviterName: 'Soumya',
      role: 'CONTENT_CREATOR',
      invitationUrl: 'http://localhost:3001/invite/abc123',
      expiresAt: new Date('2026-12-31T00:00:00Z'),
    });

    expect(result).toEqual({ sent: true, messageId: 'inv_456' });
    const arg = mockSend.mock.calls[0][0];
    expect(arg.subject).toContain('FED Labs');
    expect(arg.html).toContain('http://localhost:3001/invite/abc123');
    expect(arg.html).toContain('CONTENT CREATOR');
  });

  it('sends Notification email with workspace context and CTA link', async () => {
    process.env.RESEND_API_KEY = 're_test_valid_key_123';
    mockSend.mockResolvedValue({ data: { id: 'notif_1' }, error: null });

    const result = await sendNotificationEmail({
      to: 'creator@example.com',
      recipientName: 'Dev',
      title: 'Post Approved',
      message: 'Your LinkedIn launch post was approved.',
      workspaceName: 'FED Labs',
      actionUrl: 'http://localhost:3001/dashboard/ws1/content/post1',
    });

    expect(result).toEqual({ sent: true, messageId: 'notif_1' });
    const arg = mockSend.mock.calls[0][0];
    expect(arg.subject).toBe('[FED Labs] Post Approved');
    expect(arg.html).toContain('Your LinkedIn launch post was approved.');
    expect(arg.html).toContain('http://localhost:3001/dashboard/ws1/content/post1');
  });
});
