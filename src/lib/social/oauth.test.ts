import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  normalizePlatform,
  getOAuthConfig,
  getRequiredEnvVarsForPlatform,
  buildAuthorizationUrl,
  generatePkcePair,
  exchangeCodeForTokensAndProfile,
  OAuthPlatformConfig,
} from './oauth';

vi.mock('crypto', () => ({
  default: {
    randomBytes: vi.fn(() => Buffer.from('test-verifier')),
    createHash: vi.fn(() => ({
      update: vi.fn().mockReturnThis(),
      digest: vi.fn().mockReturnValue('test-challenge'),
    })),
  },
}));

function parseUrl(url: string): URL {
  const parsed = new URL(url, 'http://localhost:3001');
  return parsed;
}

describe('OAuth utilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXTAUTH_URL = 'http://localhost:3001';
    process.env.X_CLIENT_ID = 'x-client-id';
    process.env.X_CLIENT_SECRET = 'x-client-secret';
    process.env.LINKEDIN_CLIENT_ID = 'li-client-id';
    process.env.LINKEDIN_CLIENT_SECRET = 'li-client-secret';
    process.env.META_APP_ID = 'meta-app-id';
    process.env.META_APP_SECRET = 'meta-app-secret';
  });

  afterEach(() => {
    delete process.env.NEXTAUTH_URL;
    delete process.env.X_CLIENT_ID;
    delete process.env.X_CLIENT_SECRET;
    delete process.env.LINKEDIN_CLIENT_ID;
    delete process.env.LINKEDIN_CLIENT_SECRET;
    delete process.env.META_APP_ID;
    delete process.env.META_APP_SECRET;
  });

  describe('normalizePlatform', () => {
    it('normalizes valid platform names', () => {
      expect(normalizePlatform('instagram')).toBe('INSTAGRAM');
      expect(normalizePlatform('facebook')).toBe('FACEBOOK');
      expect(normalizePlatform('linkedin')).toBe('LINKEDIN');
      expect(normalizePlatform('x')).toBe('X');
      expect(normalizePlatform('X')).toBe('X');
    });

    it('returns null for invalid platform', () => {
      expect(normalizePlatform('tiktok')).toBeNull();
      expect(normalizePlatform('')).toBeNull();
      expect(normalizePlatform('invalid')).toBeNull();
    });
  });

  describe('getRequiredEnvVarsForPlatform', () => {
    it('returns correct env vars for X', () => {
      expect(getRequiredEnvVarsForPlatform('X')).toEqual(['X_CLIENT_ID', 'X_CLIENT_SECRET']);
    });

    it('returns correct env vars for LinkedIn', () => {
      expect(getRequiredEnvVarsForPlatform('LINKEDIN')).toEqual(['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET']);
    });

    it('returns correct env vars for Meta platforms', () => {
      expect(getRequiredEnvVarsForPlatform('FACEBOOK')).toEqual(['META_APP_ID', 'META_APP_SECRET']);
      expect(getRequiredEnvVarsForPlatform('INSTAGRAM')).toEqual(['META_APP_ID', 'META_APP_SECRET']);
    });
  });

  describe('getOAuthConfig', () => {
    it('returns config for X when env vars are set', () => {
      const config = getOAuthConfig('X');
      
      expect(config).toMatchObject({
        platform: 'X',
        clientId: 'x-client-id',
        clientSecret: 'x-client-secret',
        redirectUri: 'http://localhost:3001/api/oauth/x/callback',
        requiredEnvVars: ['X_CLIENT_ID', 'X_CLIENT_SECRET'],
      });
    });

    it('returns config for LinkedIn when env vars are set', () => {
      const config = getOAuthConfig('LINKEDIN');
      
      expect(config).toMatchObject({
        platform: 'LINKEDIN',
        clientId: 'li-client-id',
        clientSecret: 'li-client-secret',
        redirectUri: 'http://localhost:3001/api/oauth/linkedin/callback',
        requiredEnvVars: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
      });
    });

    it('returns config for Facebook when env vars are set', () => {
      const config = getOAuthConfig('FACEBOOK');
      
      expect(config).toMatchObject({
        platform: 'FACEBOOK',
        clientId: 'meta-app-id',
        clientSecret: 'meta-app-secret',
        redirectUri: 'http://localhost:3001/api/oauth/facebook/callback',
        requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET'],
      });
    });

    it('returns config for Instagram when env vars are set', () => {
      const config = getOAuthConfig('INSTAGRAM');
      
      expect(config).toMatchObject({
        platform: 'INSTAGRAM',
        clientId: 'meta-app-id',
        clientSecret: 'meta-app-secret',
        redirectUri: 'http://localhost:3001/api/oauth/instagram/callback',
        requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET'],
      });
    });

    it('returns null when required env vars are missing', () => {
      delete process.env.X_CLIENT_ID;
      delete process.env.X_CLIENT_SECRET;
      
      expect(getOAuthConfig('X')).toBeNull();
    });

    it('uses custom redirect URI from env when provided', () => {
      process.env.X_REDIRECT_URI = 'https://custom.example.com/callback';
      
      const config = getOAuthConfig('X');
      
      expect(config?.redirectUri).toBe('https://custom.example.com/callback');
    });
  });

  describe('generatePkcePair', () => {
    it('generates verifier and challenge', () => {
      const { codeVerifier, codeChallenge } = generatePkcePair();
      
      expect(codeVerifier).toBeDefined();
      expect(codeChallenge).toBeDefined();
      expect(typeof codeVerifier).toBe('string');
      expect(typeof codeChallenge).toBe('string');
    });
  });

  describe('buildAuthorizationUrl', () => {
    const baseConfig: OAuthPlatformConfig = {
      platform: 'X',
      clientId: 'test-client-id',
      clientSecret: 'test-secret',
      redirectUri: 'http://localhost:3001/callback',
      requiredEnvVars: [],
    };

    it('builds X authorization URL with PKCE', () => {
      const url = buildAuthorizationUrl(baseConfig, 'test-state', 'test-challenge');
      const parsed = parseUrl(url);
      
      expect(parsed.origin + parsed.pathname).toBe('https://twitter.com/i/oauth2/authorize');
      expect(parsed.searchParams.get('response_type')).toBe('code');
      expect(parsed.searchParams.get('client_id')).toBe('test-client-id');
      expect(parsed.searchParams.get('redirect_uri')).toBe('http://localhost:3001/callback');
      expect(parsed.searchParams.get('scope')).toBe('tweet.read tweet.write users.read offline.access');
      expect(parsed.searchParams.get('state')).toBe('test-state');
      expect(parsed.searchParams.get('code_challenge')).toBe('test-challenge');
      expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    });

    it('builds LinkedIn authorization URL', () => {
      const config = { ...baseConfig, platform: 'LINKEDIN' as const };
      const url = buildAuthorizationUrl(config, 'test-state');
      const parsed = parseUrl(url);
      
      expect(parsed.origin + parsed.pathname).toBe('https://www.linkedin.com/oauth/v2/authorization');
      expect(parsed.searchParams.get('response_type')).toBe('code');
      expect(parsed.searchParams.get('scope')).toBe('openid profile email w_member_social');
    });

    it('builds Facebook authorization URL', () => {
      const config = { ...baseConfig, platform: 'FACEBOOK' as const };
      const url = buildAuthorizationUrl(config, 'test-state');
      const parsed = parseUrl(url);
      
      expect(parsed.origin + parsed.pathname).toBe('https://www.facebook.com/v19.0/dialog/oauth');
      expect(parsed.searchParams.get('scope')).toBe('pages_show_list,pages_read_engagement,pages_manage_posts');
    });

    it('builds Instagram authorization URL', () => {
      const config = { ...baseConfig, platform: 'INSTAGRAM' as const };
      const url = buildAuthorizationUrl(config, 'test-state');
      const parsed = parseUrl(url);
      
      expect(parsed.origin + parsed.pathname).toBe('https://www.facebook.com/v19.0/dialog/oauth');
      expect(parsed.searchParams.get('scope')).toBe('instagram_basic,instagram_content_publish,pages_show_list');
    });
  });

  describe('exchangeCodeForTokensAndProfile', () => {
    const baseConfig: OAuthPlatformConfig = {
      platform: 'X',
      clientId: 'test-client-id',
      clientSecret: 'test-secret',
      redirectUri: 'http://localhost:3001/callback',
      requiredEnvVars: [],
    };

    beforeEach(() => {
      vi.stubGlobal('fetch', vi.fn());
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('exchanges code for X tokens and profile', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({
            access_token: 'x-access-token',
            refresh_token: 'x-refresh-token',
            expires_in: 7200,
            scope: 'tweet.read tweet.write',
          }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({
            data: { id: '12345', name: 'Test User', username: 'testuser' },
          }),
        } as Response);

      const result = await exchangeCodeForTokensAndProfile(baseConfig, 'auth-code', 'verifier');

      expect(result).toMatchObject({
        platformAccountId: '12345',
        accountName: 'Test User',
        accountUsername: 'testuser',
        accessToken: 'x-access-token',
        refreshToken: 'x-refresh-token',
        expiresIn: 7200,
        scope: 'tweet.read tweet.write',
      });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('throws error when X token exchange fails', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: false,
        text: vi.fn().mockResolvedValue('Invalid code'),
      } as Response);

      await expect(exchangeCodeForTokensAndProfile(baseConfig, 'bad-code', 'verifier'))
        .rejects.toThrow('X OAuth token exchange failed');
    });

    it('exchanges code for LinkedIn tokens and profile', async () => {
      const config = { ...baseConfig, platform: 'LINKEDIN' as const };
      const mockFetch = vi.mocked(fetch);
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({
            access_token: 'li-access-token',
            refresh_token: 'li-refresh-token',
            expires_in: 5184000,
            scope: 'openid profile email',
          }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({
            sub: 'linkedin-user-123',
            name: 'LinkedIn User',
            given_name: 'LinkedIn',
            family_name: 'User',
            email: 'user@example.com',
          }),
        } as Response);

      const result = await exchangeCodeForTokensAndProfile(config, 'auth-code');

      expect(result).toMatchObject({
        platformAccountId: 'linkedin-user-123',
        accountName: 'LinkedIn User',
        accountUsername: 'user@example.com',
        accessToken: 'li-access-token',
        refreshToken: 'li-refresh-token',
        expiresIn: 5184000,
      });
    });

    it('exchanges code for Facebook tokens and gets page', async () => {
      const config = { ...baseConfig, platform: 'FACEBOOK' as const };
      const mockFetch = vi.mocked(fetch);
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ access_token: 'short-token' }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ access_token: 'long-token', expires_in: 5184000 }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({
            data: [{ id: 'page-123', name: 'Test Page', username: 'testpage', access_token: 'page-token' }],
          }),
        } as Response);

      const result = await exchangeCodeForTokensAndProfile(config, 'auth-code');

      expect(result).toMatchObject({
        platformAccountId: 'page-123',
        accountName: 'Test Page',
        accountUsername: 'testpage',
        accessToken: 'page-token',
        expiresIn: 5184000,
      });
    });

    it('exchanges code for Instagram tokens and finds business account', async () => {
      const config = { ...baseConfig, platform: 'INSTAGRAM' as const };
      const mockFetch = vi.mocked(fetch);
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ access_token: 'short-token' }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ access_token: 'long-token', expires_in: 5184000 }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({
            data: [{
              id: 'page-123',
              instagram_business_account: { id: 'ig-123', username: 'iguser', name: 'IG Business' },
            }],
          }),
        } as Response);

      const result = await exchangeCodeForTokensAndProfile(config, 'auth-code');

      expect(result).toMatchObject({
        platformAccountId: 'ig-123',
        accountName: 'IG Business',
        accountUsername: 'iguser',
        accessToken: 'long-token',
      });
    });

    it('throws error when no Instagram business account found', async () => {
      const config = { ...baseConfig, platform: 'INSTAGRAM' as const };
      const mockFetch = vi.mocked(fetch);
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ access_token: 'short-token' }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ access_token: 'long-token', expires_in: 5184000 }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ data: [{ id: 'page-123' }] }),
        } as Response);

      await expect(exchangeCodeForTokensAndProfile(config, 'auth-code'))
        .rejects.toThrow('No Instagram Business or Creator account linked');
    });
  });
});