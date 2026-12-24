import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ensureValidSocialAccountToken, handlePlatformAuthError, TokenExpiredError } from './tokens';
import { prisma } from '@/lib/prisma';
import { decryptToken, encryptToken } from '@/lib/crypto';
import { createNotification } from '@/lib/auth-utils';
import { getOAuthConfig, normalizePlatform } from './oauth';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    socialAccount: { update: vi.fn() },
    workspaceMember: { findMany: vi.fn() },
  },
}));

vi.mock('@/lib/crypto', () => ({
  decryptToken: vi.fn(),
  encryptToken: vi.fn(),
}));

vi.mock('@/lib/auth-utils', () => ({
  createNotification: vi.fn(),
}));

vi.mock('./oauth', () => ({
  getOAuthConfig: vi.fn(),
  normalizePlatform: vi.fn(),
}));

vi.stubGlobal('fetch', vi.fn());
const mockFetch = vi.mocked(fetch);

const mockPrisma = vi.mocked(prisma);
const mockDecryptToken = vi.mocked(decryptToken);
const mockEncryptToken = vi.mocked(encryptToken);
const mockCreateNotification = vi.mocked(createNotification);
const mockGetOAuthConfig = vi.mocked(getOAuthConfig);
const mockNormalizePlatform = vi.mocked(normalizePlatform);

function createMockFetchResponse(body: any, ok = true, status = 200) {
  return {
    ok,
    status,
    json: vi.fn().mockResolvedValue(body),
    text: vi.fn().mockResolvedValue(JSON.stringify(body)),
  } as Response;
}

describe('Social tokens', () => {
  const baseAccount = {
    id: 'account-1',
    workspaceId: 'workspace-1',
    ownerId: 'user-1',
    platform: 'X',
    accountName: 'Test Account',
    status: 'CONNECTED',
    accessToken: 'encrypted-access-token',
    refreshToken: 'encrypted-refresh-token',
    tokenExpiresAt: new Date('2024-12-31'),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T12:00:00Z'));
    process.env.NEXTAUTH_URL = 'http://localhost:3001';
    process.env.X_CLIENT_ID = 'x-client-id';
    process.env.X_CLIENT_SECRET = 'x-client-secret';
    process.env.LINKEDIN_CLIENT_ID = 'li-client-id';
    process.env.LINKEDIN_CLIENT_SECRET = 'li-client-secret';
    process.env.META_APP_ID = 'meta-app-id';
    process.env.META_APP_SECRET = 'meta-app-secret';

    mockDecryptToken.mockReturnValue('decrypted-access-token');
    mockEncryptToken.mockReturnValue('encrypted-new-token');
    mockNormalizePlatform.mockImplementation((p) => p.toUpperCase() as any);
    mockGetOAuthConfig.mockReturnValue({
      platform: 'X',
      clientId: 'x-client-id',
      clientSecret: 'x-client-secret',
      redirectUri: 'http://localhost:3001/callback',
      requiredEnvVars: [],
    });
    mockPrisma.socialAccount.update.mockResolvedValue({});
    mockPrisma.workspaceMember.findMany.mockResolvedValue([]);
    mockCreateNotification.mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
    delete process.env.NEXTAUTH_URL;
    delete process.env.X_CLIENT_ID;
    delete process.env.X_CLIENT_SECRET;
    delete process.env.LINKEDIN_CLIENT_ID;
    delete process.env.LINKEDIN_CLIENT_SECRET;
    delete process.env.META_APP_ID;
    delete process.env.META_APP_SECRET;
  });

  describe('ensureValidSocialAccountToken', () => {
    it('throws TokenExpiredError for DISCONNECTED account', async () => {
      await expect(ensureValidSocialAccountToken({
        ...baseAccount,
        status: 'DISCONNECTED',
      })).rejects.toThrow(TokenExpiredError);
    });

    it('throws TokenExpiredError for EXPIRED account', async () => {
      await expect(ensureValidSocialAccountToken({
        ...baseAccount,
        status: 'EXPIRED',
      })).rejects.toThrow(TokenExpiredError);
    });

    it('throws TokenExpiredError when access token is missing', async () => {
      mockDecryptToken.mockReturnValue(null);

      await expect(ensureValidSocialAccountToken(baseAccount)).rejects.toThrow(TokenExpiredError);
      expect(mockPrisma.socialAccount.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'account-1' },
          data: { status: 'EXPIRED' },
        })
      );
    });

    it('returns access token when not expired', async () => {
      const result = await ensureValidSocialAccountToken(baseAccount);

      expect(result).toBe('decrypted-access-token');
      expect(mockDecryptToken).toHaveBeenCalledWith('encrypted-access-token');
    });

    it('refreshes token when expired', async () => {
      const expiredAccount = {
        ...baseAccount,
        tokenExpiresAt: new Date('2024-01-01T12:04:00Z'), // 4 minutes from now (within 5 min threshold)
      };
      mockDecryptToken
        .mockReturnValueOnce('old-access-token')
        .mockReturnValueOnce('old-refresh-token');
      mockFetch.mockResolvedValueOnce(createMockFetchResponse({
        access_token: 'new-access-token',
        refresh_token: 'new-refresh-token',
        expires_in: 7200,
      }));

      const result = await ensureValidSocialAccountToken(expiredAccount);

      expect(result).toBe('new-access-token');
      const fetchCall = mockFetch.mock.calls[0];
      const body = fetchCall[1].body as URLSearchParams;
      expect(body.get('grant_type')).toBe('refresh_token');
      expect(mockPrisma.socialAccount.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            accessToken: 'encrypted-new-token',
            refreshToken: 'encrypted-new-token',
            status: 'CONNECTED',
          }),
        })
      );
    });

    it('throws TokenExpiredError when refresh token missing', async () => {
      const expiredAccount = {
        ...baseAccount,
        tokenExpiresAt: new Date('2024-01-01T12:04:00Z'),
        refreshToken: null,
      };
      mockDecryptToken.mockReturnValueOnce('old-access-token').mockReturnValueOnce(null);

      await expect(ensureValidSocialAccountToken(expiredAccount)).rejects.toThrow(TokenExpiredError);
    });

    it('throws TokenExpiredError when OAuth config missing', async () => {
      const expiredAccount = {
        ...baseAccount,
        tokenExpiresAt: new Date('2024-01-01T12:04:00Z'),
      };
      mockGetOAuthConfig.mockReturnValue(null);
      mockDecryptToken
        .mockReturnValueOnce('old-access-token')
        .mockReturnValueOnce('old-refresh-token');

      await expect(ensureValidSocialAccountToken(expiredAccount)).rejects.toThrow(TokenExpiredError);
    });

    it('refreshes LinkedIn token', async () => {
      const expiredAccount = {
        ...baseAccount,
        platform: 'LINKEDIN',
        tokenExpiresAt: new Date('2024-01-01T12:04:00Z'),
      };
      mockGetOAuthConfig.mockReturnValue({
        platform: 'LINKEDIN',
        clientId: 'li-client-id',
        clientSecret: 'li-client-secret',
        redirectUri: 'http://localhost:3001/callback',
        requiredEnvVars: [],
      });
      mockDecryptToken
        .mockReturnValueOnce('old-access-token')
        .mockReturnValueOnce('old-refresh-token');
      mockFetch.mockResolvedValueOnce(createMockFetchResponse({
        access_token: 'new-li-token',
        refresh_token: 'new-li-refresh',
        expires_in: 5184000,
      }));

      const result = await ensureValidSocialAccountToken(expiredAccount);

      expect(result).toBe('new-li-token');
      const fetchCall = mockFetch.mock.calls[0];
      const body = fetchCall[1].body as URLSearchParams;
      expect(body.get('grant_type')).toBe('refresh_token');
    });

    it('refreshes Meta (Facebook/Instagram) token', async () => {
      const expiredAccount = {
        ...baseAccount,
        platform: 'FACEBOOK',
        tokenExpiresAt: new Date('2024-01-01T12:04:00Z'),
      };
      mockGetOAuthConfig.mockReturnValue({
        platform: 'FACEBOOK',
        clientId: 'meta-app-id',
        clientSecret: 'meta-app-secret',
        redirectUri: 'http://localhost:3001/callback',
        requiredEnvVars: [],
      });
      mockDecryptToken
        .mockReturnValueOnce('old-access-token')
        .mockReturnValueOnce('old-refresh-token');
      mockFetch.mockResolvedValueOnce(createMockFetchResponse({
        access_token: 'new-meta-token',
        expires_in: 5184000,
      }));

      const result = await ensureValidSocialAccountToken(expiredAccount);

      expect(result).toBe('new-meta-token');
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('graph.facebook.com/v19.0/oauth/access_token')
      );
    });

    it('handles refresh failure', async () => {
      const expiredAccount = {
        ...baseAccount,
        tokenExpiresAt: new Date('2024-01-01T12:04:00Z'),
      };
      mockDecryptToken
        .mockReturnValueOnce('old-access-token')
        .mockReturnValueOnce('old-refresh-token');
      mockFetch.mockResolvedValueOnce(createMockFetchResponse({}, false, 400));

      await expect(ensureValidSocialAccountToken(expiredAccount)).rejects.toThrow(TokenExpiredError);
      expect(mockPrisma.socialAccount.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'EXPIRED' },
        })
      );
    });
  });

  describe('handlePlatformAuthError', () => {
    it('marks account expired and notifies admins and owner', async () => {
      mockPrisma.workspaceMember.findMany.mockResolvedValue([
        { userId: 'admin-1' },
        { userId: 'admin-2' },
      ]);
      mockPrisma.socialAccount.update.mockResolvedValue({});

      await handlePlatformAuthError(
        { ...baseAccount, ownerId: 'user-1' },
        'Invalid token'
      );

      expect(mockPrisma.socialAccount.update).toHaveBeenCalledWith({
        where: { id: 'account-1' },
        data: { status: 'EXPIRED' },
      });
      expect(mockCreateNotification).toHaveBeenCalledTimes(3); // owner + 2 admins
    });

    it('does not duplicate notifications for owner who is also admin', async () => {
      mockPrisma.workspaceMember.findMany.mockResolvedValue([
        { userId: 'user-1' }, // owner is also admin
      ]);
      mockPrisma.socialAccount.update.mockResolvedValue({});

      await handlePlatformAuthError(
        { ...baseAccount, ownerId: 'user-1' },
        'Invalid token'
      );

      expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    });
  });
});