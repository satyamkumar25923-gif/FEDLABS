import { Resend } from 'resend';
import { z } from 'zod';
import {
  renderInvitationEmail,
  renderNotificationEmail,
  renderPasswordResetEmail,
  renderSignInCodeEmail,
  renderVerificationEmail,
  renderWelcomeEmail,
} from './email-templates';

const emailAddressSchema = z.string().trim().email();

export interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
  dedupeKey?: string;
  dedupeWindowMs?: number;
}

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
  messageId?: string;
  deduped?: boolean;
}

const globalForEmail = globalThis as unknown as {
  recentEmailSends?: Map<string, number>;
};

const recentEmailSends = globalForEmail.recentEmailSends ?? new Map<string, number>();
if (!globalForEmail.recentEmailSends) {
  globalForEmail.recentEmailSends = recentEmailSends;
}

export function isResendConfigured(): boolean {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  return Boolean(
    apiKey &&
      apiKey !== 're_your_actual_api_key' &&
      apiKey !== 're_xxxxxxxxx'
  );
}

function getResendClient(): Resend {
  return new Resend(process.env.RESEND_API_KEY!.trim());
}

export function getAppBaseUrl(): string {
  return (process.env.APP_URL || process.env.NEXTAUTH_URL || 'http://localhost:3001').replace(/\/$/, '');
}

/**
 * Sends a transactional email through the Resend API with validation,
 * deduplication for accidental double-submits, and structured logging.
 */
export async function sendEmail(params: SendEmailParams): Promise<EmailSendResult> {
  if (!isResendConfigured()) {
    return {
      sent: false,
      reason: 'Resend is not configured. Set RESEND_API_KEY in .env',
    };
  }

  const recipients = (Array.isArray(params.to) ? params.to : [params.to]).map((addr) =>
    addr.trim().toLowerCase()
  );

  if (recipients.length === 0) {
    return { sent: false, reason: 'At least one recipient email address is required' };
  }

  for (const addr of recipients) {
    const parsed = emailAddressSchema.safeParse(addr);
    if (!parsed.success) {
      return { sent: false, reason: `Invalid recipient email address: ${addr}` };
    }
  }

  if (params.dedupeKey) {
    const windowMs = params.dedupeWindowMs ?? 15_000;
    const now = Date.now();
    const lastSentAt = recentEmailSends.get(params.dedupeKey);
    if (lastSentAt && now - lastSentAt < windowMs) {
      return {
        sent: false,
        deduped: true,
        reason: 'Duplicate email submission suppressed',
      };
    }
    recentEmailSends.set(params.dedupeKey, now);

    // Prevent unbounded growth
    if (recentEmailSends.size > 1000) {
      for (const [key, ts] of recentEmailSends.entries()) {
        if (now - ts > 60_000) recentEmailSends.delete(key);
      }
    }
  }

  const from = params.from || process.env.EMAIL_FROM || 'Unify <onboarding@resend.dev>';
  const resend = getResendClient();
  const payload = {
    from,
    to: recipients,
    subject: params.subject,
    html: params.html,
    text: params.text,
    replyTo: params.replyTo,
  };

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { data, error } = await resend.emails.send(payload);

      if (error) {
        const msg = error.message || 'Resend delivery failed';
        const isTransient =
          attempt === 1 &&
          /rate limit|too many requests|unable to fetch|timeout|network/i.test(msg);
        if (isTransient) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }

        console.error('[Email] Resend API error:', {
          to: recipients,
          subject: params.subject,
          message: msg,
        });
        if (params.dedupeKey) recentEmailSends.delete(params.dedupeKey);
        return {
          sent: false,
          reason: msg,
        };
      }

      console.info('[Email] Delivered via Resend:', {
        id: data?.id,
        to: recipients,
        subject: params.subject,
      });

      return {
        sent: true,
        messageId: data?.id,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Resend delivery failed';
      if (attempt === 1) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      if (params.dedupeKey) recentEmailSends.delete(params.dedupeKey);
      console.error('[Email] Unexpected Resend failure:', err);
      return {
        sent: false,
        reason: msg,
      };
    }
  }

  return { sent: false, reason: 'Resend delivery failed' };
}

export async function sendWelcomeEmail(params: {
  to: string;
  name: string;
}): Promise<EmailSendResult> {
  const { subject, text, html } = renderWelcomeEmail({
    name: params.name,
    dashboardUrl: `${getAppBaseUrl()}/dashboard`,
  });
  return sendEmail({
    to: params.to,
    subject,
    text,
    html,
    dedupeKey: `welcome:${params.to.trim().toLowerCase()}`,
  });
}

export async function sendVerificationEmail(params: {
  to: string;
  name?: string | null;
  token: string;
  expiresInHours?: number;
}): Promise<EmailSendResult> {
  const verificationUrl = `${getAppBaseUrl()}/auth/verify-email?token=${encodeURIComponent(params.token)}`;
  const { subject, text, html } = renderVerificationEmail({
    name: params.name,
    verificationUrl,
    expiresInHours: params.expiresInHours,
  });
  return sendEmail({
    to: params.to,
    subject,
    text,
    html,
    dedupeKey: `verify:${params.to.trim().toLowerCase()}`,
    dedupeWindowMs: 10_000,
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  name?: string | null;
  token: string;
  expiresInMinutes?: number;
}): Promise<EmailSendResult> {
  const resetUrl = `${getAppBaseUrl()}/auth/reset-password?token=${encodeURIComponent(params.token)}`;
  const { subject, text, html } = renderPasswordResetEmail({
    name: params.name,
    resetUrl,
    expiresInMinutes: params.expiresInMinutes,
  });
  return sendEmail({
    to: params.to,
    subject,
    text,
    html,
    dedupeKey: `reset:${params.to.trim().toLowerCase()}`,
    dedupeWindowMs: 30_000,
  });
}

export async function sendInvitationEmail(params: {
  to: string;
  recipientName?: string | null;
  workspaceName: string;
  inviterName: string;
  role: string;
  permissionSummary?: string[];
  personalMessage?: string | null;
  invitationUrl: string;
  expiresAt: Date;
  otpCode?: string | null;
  otpExpiresInMinutes?: number;
  bypassDedupe?: boolean;
}): Promise<EmailSendResult> {
  const { subject, text, html } = renderInvitationEmail(params);
  const invitationFrom =
    process.env.INVITATION_FROM_EMAIL?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    'Unify <onboarding@resend.dev>';
  return sendEmail({
    from: invitationFrom,
    to: params.to,
    subject,
    text,
    html,
    dedupeKey: params.bypassDedupe
      ? undefined
      : `invite:${params.to.trim().toLowerCase()}:${params.invitationUrl}`,
  });
}

export async function sendSignInCodeEmail(params: {
  to: string;
  name?: string | null;
  code: string;
  token: string;
  callbackUrl?: string;
  expiresInMinutes?: number;
}): Promise<EmailSendResult> {
  const qs = new URLSearchParams({
    email: params.to.trim().toLowerCase(),
    token: params.token,
  });
  if (params.callbackUrl) qs.set('callbackUrl', params.callbackUrl);
  const signInUrl = `${getAppBaseUrl()}/auth/signin?${qs.toString()}`;
  const { subject, text, html } = renderSignInCodeEmail({
    name: params.name,
    code: params.code,
    signInUrl,
    expiresInMinutes: params.expiresInMinutes,
  });
  return sendEmail({
    to: params.to,
    subject,
    text,
    html,
    dedupeKey: `signin:${params.to.trim().toLowerCase()}:${params.code}`,
    dedupeWindowMs: 10_000,
  });
}

export async function sendNotificationEmail(params: {
  to: string;
  recipientName?: string | null;
  title: string;
  message: string;
  workspaceName?: string;
  actionUrl?: string;
}): Promise<EmailSendResult> {
  const { subject, text, html } = renderNotificationEmail(params);
  return sendEmail({
    to: params.to,
    subject,
    text,
    html,
  });
}
