import crypto from 'crypto';
import { z } from 'zod';
import { decryptToken, encryptToken } from './crypto';
import { getAppBaseUrl } from './email';
import { prisma } from './prisma';

export const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1';
export const GOOGLE_OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_OAUTH_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const GMAIL_OAUTH_SCOPES = `${GMAIL_SEND_SCOPE} openid email`;

export type GmailAuthErrorCode =
  | 'CONFIG_MISSING'
  | 'NOT_CONNECTED'
  | 'EXPIRED'
  | 'REVOKED'
  | 'SCOPE_MISSING';

export class GmailAuthError extends Error {
  code: GmailAuthErrorCode;
  statusCode: number;

  constructor(code: GmailAuthErrorCode, message: string, statusCode = 401) {
    super(message);
    this.name = 'GmailAuthError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  configured: boolean;
}

export function getGoogleOAuthConfig(originOverride?: string): GoogleOAuthConfig {
  const clientId =
    process.env.GOOGLE_GMAIL_CLIENT_ID?.trim() ||
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    '';
  const clientSecret =
    process.env.GOOGLE_GMAIL_CLIENT_SECRET?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim() ||
    '';
  const redirectUri =
    process.env.GOOGLE_GMAIL_REDIRECT_URI?.trim() ||
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${originOverride || getAppBaseUrl()}/api/google/callback`;

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

export function buildGmailAuthorizationUrl(
  config: GoogleOAuthConfig,
  state: string,
  codeChallenge?: string
): string {
  const url = new URL(GOOGLE_OAUTH_AUTH_URL);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GMAIL_OAUTH_SCOPES);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  if (codeChallenge) {
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  return url.toString();
}

function parseEmailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  const parts = idToken.split('.');
  if (parts.length < 2) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      email?: unknown;
    };
    return typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

export async function exchangeGoogleCodeForTokens(params: {
  code: string;
  codeVerifier?: string | null;
  originOverride?: string;
}): Promise<{
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scope: string;
  email: string | null;
}> {
  const config = getGoogleOAuthConfig(params.originOverride);
  if (!config.configured) {
    throw new GmailAuthError(
      'CONFIG_MISSING',
      'Google Cloud OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured on the server.',
      503
    );
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
  });
  if (params.codeVerifier) {
    body.set('code_verifier', params.codeVerifier);
  }

  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    id_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new GmailAuthError(
      'REVOKED',
      data.error_description || data.error || 'Failed to exchange Google authorization code for tokens',
      400
    );
  }

  const grantedScope = data.scope || '';
  if (grantedScope && !grantedScope.split(/\s+/).includes(GMAIL_SEND_SCOPE)) {
    throw new GmailAuthError(
      'SCOPE_MISSING',
      'The required Gmail send permission (gmail.send) was not granted. Please authorize Gmail send access.',
      403
    );
  }

  let email = parseEmailFromIdToken(data.id_token);
  if (!email) {
    try {
      const userRes = await fetch(GOOGLE_USERINFO_URL, {
        headers: { Authorization: `Bearer ${data.access_token}` },
      });
      if (userRes.ok) {
        const profile = (await userRes.json()) as { email?: string };
        if (profile.email) {
          email = profile.email.trim().toLowerCase();
        }
      }
    } catch {
      // Non-fatal fallback handled by caller
    }
  }

  const expiresAt =
    typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
      ? new Date(Date.now() + data.expires_in * 1000)
      : null;

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    expiresAt,
    scope: grantedScope || GMAIL_SEND_SCOPE,
    email,
  };
}

export async function refreshGmailAccessToken(connection: {
  id: string;
  userId: string;
  email: string;
  refreshToken: string | null;
}): Promise<string> {
  const config = getGoogleOAuthConfig();
  if (!config.configured) {
    throw new GmailAuthError(
      'CONFIG_MISSING',
      'Google Cloud OAuth credentials are missing on the server.',
      503
    );
  }

  const plaintextRefresh = decryptToken(connection.refreshToken);
  if (!plaintextRefresh) {
    await prisma.gmailConnection.update({
      where: { id: connection.id },
      data: {
        status: 'EXPIRED',
        lastError: 'Access token expired and no refresh token is stored. Please reconnect Gmail.',
      },
    });
    throw new GmailAuthError(
      'EXPIRED',
      'Your Gmail authorization has expired. Please reconnect your Gmail account.',
      401
    );
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: plaintextRefresh,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });

  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    const isRevoked = data.error === 'invalid_grant' || res.status === 400 || res.status === 401;
    const status = isRevoked ? 'REVOKED' : 'EXPIRED';
    const reason =
      data.error_description ||
      data.error ||
      'Google rejected the refresh token. Please reconnect your Gmail account.';

    await prisma.gmailConnection.update({
      where: { id: connection.id },
      data: {
        status,
        accessToken: '',
        ...(isRevoked ? { refreshToken: null } : {}),
        lastError: reason,
      },
    });

    throw new GmailAuthError(status, reason, 401);
  }

  const expiresAt =
    typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
      ? new Date(Date.now() + data.expires_in * 1000)
      : new Date(Date.now() + 3600 * 1000);

  await prisma.gmailConnection.update({
    where: { id: connection.id },
    data: {
      accessToken: encryptToken(data.access_token),
      refreshToken: encryptToken(data.refresh_token || plaintextRefresh),
      tokenExpiresAt: expiresAt,
      ...(data.scope ? { scope: data.scope } : {}),
      status: 'CONNECTED',
      lastError: null,
    },
  });

  return data.access_token;
}

export async function ensureValidGmailToken(userId: string): Promise<{
  accessToken: string;
  email: string;
  connectionId: string;
  refreshToken: string | null;
}> {
  const connection = await prisma.gmailConnection.findUnique({
    where: { userId },
  });

  if (!connection) {
    throw new GmailAuthError(
      'NOT_CONNECTED',
      'Gmail account is not connected. Connect your Gmail account before sending team invitations.',
      400
    );
  }

  if (connection.status === 'REVOKED') {
    throw new GmailAuthError(
      'REVOKED',
      'Your Gmail access was revoked or disconnected. Please reconnect your Gmail account.',
      401
    );
  }

  const plaintextAccess = decryptToken(connection.accessToken);
  const refreshWindowMs = 60 * 1000;
  const needsRefresh =
    connection.status === 'EXPIRED' ||
    !plaintextAccess ||
    (connection.tokenExpiresAt !== null &&
      connection.tokenExpiresAt.getTime() <= Date.now() + refreshWindowMs);

  const accessToken = needsRefresh
    ? await refreshGmailAccessToken(connection)
    : plaintextAccess;

  return {
    accessToken,
    email: connection.email,
    connectionId: connection.id,
    refreshToken: connection.refreshToken,
  };
}

function assertSingleLineHeader(value: string, label: string): string {
  if (/[\r\n]/.test(value)) {
    throw new Error(`Invalid ${label} header value`);
  }
  return value.trim();
}

function encodeMimeSubject(subject: string): string {
  const clean = assertSingleLineHeader(subject, 'Subject');
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

/**
 * Builds an RFC 2822 multipart/alternative MIME email encoded as base64url
 * for the official Gmail API v1 `users/me/messages/send` endpoint.
 */
export function buildRawMimeMessage(params: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): string {
  const boundary = `unify_${crypto.randomBytes(12).toString('hex')}`;
  const from = assertSingleLineHeader(params.from, 'From');
  const to = assertSingleLineHeader(params.to, 'To');
  const encodedSubject = encodeMimeSubject(params.subject);

  const lines = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.text, 'utf8').toString('base64'),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.html, 'utf8').toString('base64'),
    '',
    `--${boundary}--`,
  ];

  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url');
}

const emailAddressSchema = z.string().trim().toLowerCase().email();

export type GmailSendResult =
  | { sent: true; messageId: string; threadId?: string; fromEmail: string }
  | {
      sent: false;
      reason: string;
      statusCode: number;
      authErrorCode?: GmailAuthErrorCode;
    };

/**
 * Sends a real email through the authenticated user's connected Gmail account
 * using Google's official Gmail API v1 (`POST /gmail/v1/users/me/messages/send`).
 */
export async function sendEmailViaGmail(params: {
  userId: string;
  senderName?: string | null;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<GmailSendResult> {
  const emailCheck = emailAddressSchema.safeParse(params.to);
  if (!emailCheck.success) {
    return {
      sent: false,
      reason: `Invalid recipient email address: ${params.to}`,
      statusCode: 400,
    };
  }
  const normalizedTo = emailCheck.data;

  try {
    let tokenState = await ensureValidGmailToken(params.userId);
    const displayFrom = params.senderName
      ? `"${assertSingleLineHeader(params.senderName, 'Sender').replace(/"/g, "'")}" <${tokenState.email}>`
      : tokenState.email;

    const raw = buildRawMimeMessage({
      from: displayFrom,
      to: normalizedTo,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    const callSend = async (bearerToken: string) =>
      fetch(`${GMAIL_API_BASE}/users/me/messages/send`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw }),
      });

    let res = await callSend(tokenState.accessToken);

    // Retry once via refresh_token if Google returned 401 Unauthorized
    if (res.status === 401) {
      const refreshedAccess = await refreshGmailAccessToken({
        id: tokenState.connectionId,
        userId: params.userId,
        email: tokenState.email,
        refreshToken: tokenState.refreshToken,
      });
      tokenState = { ...tokenState, accessToken: refreshedAccess };
      res = await callSend(refreshedAccess);
    }

    const payload = (await res.json().catch(() => ({}))) as {
      id?: string;
      threadId?: string;
      error?: { message?: string; status?: string; code?: number };
    };

    if (!res.ok || !payload.id) {
      const gmailMsg =
        payload.error?.message || `Gmail API returned HTTP ${res.status}`;

      if (res.status === 401 || res.status === 403) {
        await prisma.gmailConnection.update({
          where: { id: tokenState.connectionId },
          data: { status: 'REVOKED', lastError: gmailMsg },
        });
        return {
          sent: false,
          reason: `Gmail authorization failed (${gmailMsg}). Please reconnect your Gmail account.`,
          statusCode: 401,
          authErrorCode: 'REVOKED',
        };
      }

      return {
        sent: false,
        reason: gmailMsg,
        statusCode: 502,
      };
    }

    return {
      sent: true,
      messageId: payload.id,
      threadId: payload.threadId,
      fromEmail: tokenState.email,
    };
  } catch (err) {
    if (err instanceof GmailAuthError) {
      return {
        sent: false,
        reason: err.message,
        statusCode: err.statusCode,
        authErrorCode: err.code,
      };
    }
    const reason = err instanceof Error ? err.message : 'Unexpected Gmail API error';
    console.error('[Gmail] Send exception:', reason);
    return {
      sent: false,
      reason,
      statusCode: 502,
    };
  }
}

export async function revokeAndDisconnectGmail(userId: string): Promise<void> {
  const connection = await prisma.gmailConnection.findUnique({
    where: { userId },
  });
  if (!connection) return;

  const tokenToRevoke =
    decryptToken(connection.refreshToken) || decryptToken(connection.accessToken);
  if (tokenToRevoke) {
    await fetch(GOOGLE_OAUTH_REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: tokenToRevoke }).toString(),
    }).catch(() => {});
  }

  await prisma.gmailConnection.update({
    where: { userId },
    data: {
      accessToken: '',
      refreshToken: null,
      tokenExpiresAt: null,
      status: 'REVOKED',
      lastError: 'Disconnected by user',
    },
  });
}

export async function getGmailConnectionSummary(userId: string) {
  const config = getGoogleOAuthConfig();
  const connection = await prisma.gmailConnection.findUnique({
    where: { userId },
    select: {
      email: true,
      status: true,
      scope: true,
      tokenExpiresAt: true,
      lastError: true,
      connectedAt: true,
    },
  });

  const connected = Boolean(connection && connection.status === 'CONNECTED');
  return {
    configured: config.configured,
    redirectUri: config.redirectUri,
    connected,
    email: connection?.email || null,
    status: connection?.status || 'NOT_CONNECTED',
    scope: connection?.scope || null,
    tokenExpiresAt: connection?.tokenExpiresAt?.toISOString() || null,
    lastError: connection?.lastError || null,
  };
}
