import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from './prisma';
import { createActivityLog, createNotification } from './auth-utils';
import { getAppBaseUrl } from './email';
import { renderInvitationEmail } from './email-templates';
import { sendEmailViaGmail } from './google-gmail';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_CATALOG,
  safeParseJson,
  type PermissionKey,
  type WorkspaceRoleName,
} from './rbac';

export const CANONICAL_ROLES = [
  'ADMIN',
  'MARKETING_MANAGER',
  'CONTENT_CREATOR',
  'REVIEWER',
] as const;

const ROLE_ALIASES: Record<string, WorkspaceRoleName> = {
  ADMIN: 'ADMIN',
  CO_FOUNDER: 'ADMIN',
  ENTREPRENEUR: 'ADMIN',
  MARKETING_MANAGER: 'MARKETING_MANAGER',
  MARKETING_COLLABORATOR: 'MARKETING_MANAGER',
  CONTENT_CREATOR: 'CONTENT_CREATOR',
  TEAM_MEMBER: 'CONTENT_CREATOR',
  REVIEWER: 'REVIEWER',
};

export function normalizeInvitationRole(input: string): WorkspaceRoleName {
  const key = input.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return ROLE_ALIASES[key] ?? 'CONTENT_CREATOR';
}

export const invitationPayloadSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address').max(254),
  recipientName: z.string().trim().max(100).optional().nullable(),
  role: z
    .string()
    .trim()
    .min(1)
    .transform((v) => v.toUpperCase().replace(/[\s-]+/g, '_'))
    .refine((v) => v in ROLE_ALIASES, 'Invalid role selection')
    .default('CONTENT_CREATOR'),
  message: z.string().trim().max(1000).optional().nullable(),
  permissions: z.record(z.string(), z.boolean()).optional(),
});

export function getRolePermissionLabels(
  role: string,
  customPermissions?: Record<string, boolean>
): string[] {
  const canonical = normalizeInvitationRole(role);
  const base = { ...DEFAULT_ROLE_PERMISSIONS[canonical], ...(customPermissions || {}) };
  return PERMISSION_CATALOG.filter((p) => Boolean(base[p.key as PermissionKey])).map((p) => p.name);
}

export const INVITATION_OTP_TTL_MS = 10 * 60 * 1000;
export const INVITATION_OTP_COOLDOWN_MS = 60 * 1000;
export const MAX_INVITATION_OTP_ATTEMPTS = 5;

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Generates a fresh, cryptographically random 6-digit OTP string.
 */
export function generateInvitationOtp(): string {
  return String(crypto.randomInt(100_000, 1_000_000));
}

/**
 * Computes a deterministic SHA-256 hash binding an invitation ID, normalized recipient
 * email, and 6-digit OTP so hashes cannot be reused across emails or invitations.
 */
export function hashInvitationOtp(invitationId: string, email: string, otp: string): string {
  return crypto
    .createHash('sha256')
    .update(`invite-otp:${invitationId}:${email.trim().toLowerCase()}:${otp.trim()}`)
    .digest('hex');
}

/**
 * Constant-time check comparing a user-supplied OTP against the stored SHA-256 hash.
 */
export function verifyInvitationOtpHash(
  invitationId: string,
  email: string,
  otp: string,
  expectedHash: string
): boolean {
  const actualHex = hashInvitationOtp(invitationId, email, otp);
  if (actualHex.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actualHex, 'hex'), Buffer.from(expectedHash, 'hex'));
}

/**
 * Masks the local part of an email address for display on the OTP verification screen.
 */
export function maskEmailAddress(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}${'*'.repeat(Math.min(Math.max(local.length - 2, 3), 6))}${local[local.length - 1]}@${domain}`;
}

export function sanitizeInvitationForClient<T extends { otpHash?: unknown }>(inv: T): Omit<T, 'otpHash'> {
  const copy = { ...inv };
  delete copy.otpHash;
  return copy;
}

export type InvitationDispatchResult =
  | {
      ok: true;
      invitation: Record<string, unknown> & {
        id: string;
        email: string;
        role: string;
        token: string;
        status: string;
        invitationUrl: string;
        emailSent: boolean;
        emailReason?: string;
        sentFromGmail?: string;
        messageId?: string;
      };
    }
  | { ok: false; status: number; error: string; requiresGmailAuth?: boolean };

/**
 * Shared backend workflow to validate, create, and deliver a workspace invitation
 * strictly through the sender's connected Gmail account via Gmail API v1.
 * Any Gmail auth/API error rolls back the unsent invitation so retries stay clean.
 */
export async function createAndSendWorkspaceInvitation(params: {
  workspaceId: string;
  senderId: string;
  inviterName: string;
  inviterEmail?: string | null;
  email: string;
  recipientName?: string | null;
  role: string;
  personalMessage?: string | null;
  permissions?: Record<string, boolean>;
  strictEmailDelivery?: boolean;
}): Promise<InvitationDispatchResult> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const canonicalRole = normalizeInvitationRole(params.role);

  const existingMember = await prisma.workspaceMember.findFirst({
    where: {
      workspaceId: params.workspaceId,
      user: { email: normalizedEmail },
    },
  });

  if (existingMember) {
    return { ok: false, status: 400, error: 'This user is already a member of the workspace' };
  }

  // Expire stale pending invitations before duplicate check
  await prisma.workspaceInvitation.updateMany({
    where: {
      workspaceId: params.workspaceId,
      email: normalizedEmail,
      status: 'PENDING',
      expiresAt: { lt: new Date() },
    },
    data: { status: 'EXPIRED' },
  });

  const existingPending = await prisma.workspaceInvitation.findFirst({
    where: {
      workspaceId: params.workspaceId,
      email: normalizedEmail,
      status: 'PENDING',
    },
  });

  if (existingPending) {
    return {
      ok: false,
      status: 409,
      error: 'A pending invitation already exists for this email. You can resend or revoke it.',
    };
  }

  const validPermKeys = new Set<string>(PERMISSION_CATALOG.map((p) => p.key));
  const cleanPerms: Record<string, boolean> = {};
  if (params.permissions) {
    for (const [k, v] of Object.entries(params.permissions)) {
      if (validPermKeys.has(k)) cleanPerms[k] = v;
    }
  }

  const now = Date.now();
  const invitationId = `inv_${crypto.randomBytes(12).toString('hex')}`;
  const token = crypto.randomBytes(32).toString('hex');
  const otp = generateInvitationOtp();
  const otpHash = hashInvitationOtp(invitationId, normalizedEmail, otp);
  const otpExpiresAt = new Date(now + INVITATION_OTP_TTL_MS);
  const otpSentAt = new Date(now);
  const expiresAt = new Date(now + INVITATION_TTL_MS);

  const invitation = await prisma.workspaceInvitation.create({
    data: {
      id: invitationId,
      workspaceId: params.workspaceId,
      email: normalizedEmail,
      recipientName: params.recipientName?.trim() || null,
      message: params.personalMessage?.trim() || null,
      role: canonicalRole,
      permissions: JSON.stringify(cleanPerms),
      token,
      otpHash,
      otpExpiresAt,
      otpSentAt,
      otpVerified: false,
      otpVerifiedAt: null,
      otpAttempts: 0,
      senderId: params.senderId,
      expiresAt,
    },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      workspace: { select: { id: true, name: true } },
    },
  });

  const invitationUrl = `${getAppBaseUrl()}/invite/${token}`;
  const permissionSummary = getRolePermissionLabels(canonicalRole, cleanPerms);

  const { subject, text, html } = renderInvitationEmail({
    recipientName: invitation.recipientName,
    workspaceName: invitation.workspace.name,
    inviterName: params.inviterName,
    inviterEmail: params.inviterEmail || invitation.sender.email,
    role: canonicalRole,
    permissionSummary,
    personalMessage: invitation.message,
    invitationUrl,
    expiresAt,
    otpCode: otp,
    otpExpiresInMinutes: 10,
  });

  const gmailResult = await sendEmailViaGmail({
    userId: params.senderId,
    senderName: params.inviterName,
    to: normalizedEmail,
    subject,
    text,
    html,
  });

  if (!gmailResult.sent) {
    await prisma.workspaceInvitation.delete({ where: { id: invitation.id } }).catch(() => {});
    return {
      ok: false,
      status: gmailResult.statusCode || 502,
      error: gmailResult.reason,
      requiresGmailAuth: Boolean(gmailResult.authErrorCode),
    };
  }

  await createActivityLog({
    workspaceId: params.workspaceId,
    userId: params.senderId,
    type: 'MEMBER_INVITED',
    action: `Invited ${normalizedEmail} as ${canonicalRole.replace(/_/g, ' ')} via Gmail`,
    resourceType: 'invitation',
    resourceId: invitation.id,
    metadata: {
      email: normalizedEmail,
      role: canonicalRole,
      sentFromGmail: gmailResult.fromEmail,
      messageId: gmailResult.messageId,
    },
  });

  const existingRecipient = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (existingRecipient) {
    await createNotification({
      workspaceId: params.workspaceId,
      userId: existingRecipient.id,
      type: 'WORKSPACE_INVITATION',
      title: 'Workspace Invitation',
      message: `You were invited to join ${invitation.workspace.name} as ${canonicalRole.replace(/_/g, ' ')}`,
      data: { invitationId: invitation.id, workspaceId: params.workspaceId, token },
      sendEmailNotification: false,
    }).catch((err) => console.error('[Invitation] Failed in-app notification:', err));
  }

  return {
    ok: true,
    invitation: {
      ...sanitizeInvitationForClient(invitation),
      permissions: safeParseJson<Record<string, boolean>>(invitation.permissions, {}),
      invitationUrl,
      emailSent: true,
      sentFromGmail: gmailResult.fromEmail,
      messageId: gmailResult.messageId,
    },
  };
}
