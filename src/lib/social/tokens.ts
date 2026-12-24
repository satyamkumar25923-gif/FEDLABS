import { prisma } from '@/lib/prisma';
import { decryptToken, encryptToken } from '@/lib/crypto';
import { createNotification } from '@/lib/auth-utils';
import { getOAuthConfig, normalizePlatform } from './oauth';

export class TokenExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TokenExpiredError';
  }
}

async function markAccountExpiredAndNotify(account: {
  id: string;
  workspaceId: string;
  ownerId: string;
  platform: string;
  accountName: string;
}, reason: string) {
  await prisma.socialAccount.update({
    where: { id: account.id },
    data: { status: 'EXPIRED' },
  });

  const admins = await prisma.workspaceMember.findMany({
    where: { workspaceId: account.workspaceId, role: 'ADMIN' },
    select: { userId: true },
  });

  const notifyIds = Array.from(new Set([account.ownerId, ...admins.map((a) => a.userId)]));
  await Promise.all(
    notifyIds.map((userId) =>
      createNotification({
        workspaceId: account.workspaceId,
        userId,
        type: 'SOCIAL_ACCOUNT_EXPIRED',
        title: `${account.platform} Token Expired`,
        message: `Authorization for ${account.accountName} expired (${reason}). Please reconnect the account.`,
        data: { socialAccountId: account.id, platform: account.platform },
      })
    )
  );
}

/**
 * Ensures the social account has a valid plaintext access token, refreshing it via OAuth
 * when expired/expiring if a refresh token and OAuth client credentials are present.
 */
export async function ensureValidSocialAccountToken(account: {
  id: string;
  workspaceId: string;
  ownerId: string;
  platform: string;
  accountName: string;
  status: string;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
}): Promise<string> {
  if (account.status === 'DISCONNECTED' || account.status === 'EXPIRED') {
    throw new TokenExpiredError(`Social account ${account.accountName} is ${account.status.toLowerCase()}`);
  }

  const accessToken = decryptToken(account.accessToken);
  if (!accessToken) {
    await markAccountExpiredAndNotify(account, 'missing access token');
    throw new TokenExpiredError(`Missing access token for ${account.accountName}`);
  }

  const refreshThresholdMs = 5 * 60 * 1000;
  const isExpiredOrExpiring =
    account.tokenExpiresAt !== null &&
    account.tokenExpiresAt.getTime() <= Date.now() + refreshThresholdMs;

  if (!isExpiredOrExpiring) {
    return accessToken;
  }

  const refreshToken = decryptToken(account.refreshToken);
  const platform = normalizePlatform(account.platform);
  const config = platform ? getOAuthConfig(platform) : null;

  if (!refreshToken || !config) {
    await markAccountExpiredAndNotify(account, 'token expired and cannot be refreshed automatically');
    throw new TokenExpiredError(`Access token expired for ${account.accountName}`);
  }

  try {
    let newAccessToken: string;
    let newRefreshToken: string | undefined = refreshToken;
    let expiresIn: number | undefined;

    if (platform === 'X') {
      const basicAuth = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
      const res = await fetch('https://api.twitter.com/2/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${basicAuth}`,
        },
        body: new URLSearchParams({
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      newAccessToken = data.access_token;
      newRefreshToken = data.refresh_token || refreshToken;
      expiresIn = data.expires_in;
    } else if (platform === 'LINKEDIN') {
      const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: config.clientId,
          client_secret: config.clientSecret,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      newAccessToken = data.access_token;
      newRefreshToken = data.refresh_token || refreshToken;
      expiresIn = data.expires_in;
    } else {
      const url = new URL('https://graph.facebook.com/v19.0/oauth/access_token');
      url.searchParams.set('grant_type', 'fb_exchange_token');
      url.searchParams.set('client_id', config.clientId);
      url.searchParams.set('client_secret', config.clientSecret);
      url.searchParams.set('fb_exchange_token', accessToken);
      const res = await fetch(url.toString());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      newAccessToken = data.access_token;
      expiresIn = data.expires_in;
    }

    await prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        accessToken: encryptToken(newAccessToken),
        refreshToken: newRefreshToken ? encryptToken(newRefreshToken) : null,
        tokenExpiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000) : null,
        status: 'CONNECTED',
      },
    });

    return newAccessToken;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'refresh failed';
    await markAccountExpiredAndNotify(account, reason);
    throw new TokenExpiredError(`Failed to refresh token for ${account.accountName}: ${reason}`);
  }
}

export async function handlePlatformAuthError(
  account: {
    id: string;
    workspaceId: string;
    ownerId: string;
    platform: string;
    accountName: string;
  },
  reason: string
) {
  await markAccountExpiredAndNotify(account, reason);
}
