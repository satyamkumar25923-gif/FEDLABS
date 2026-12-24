import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { publishToSocialPlatform, PlatformAuthError } from './publishers';

vi.stubGlobal('fetch', vi.fn());
const mockFetch = vi.mocked(fetch);

describe('Social publishers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXTAUTH_URL = 'http://localhost:3001';
  });

  afterEach(() => {
    delete process.env.NEXTAUTH_URL;
  });

  const baseAccount = {
    platform: 'X' as const,
    platformAccountId: '12345',
    accountUsername: 'testuser',
  };

  describe('PlatformAuthError', () => {
    it('creates error with message', () => {
      const error = new PlatformAuthError('Auth failed');
      expect(error.message).toBe('Auth failed');
      expect(error.name).toBe('PlatformAuthError');
    });
  });

  describe('publishToX', () => {
    it('publishes tweet successfully', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ data: { id: 'tweet-123' } }),
      } as Response);

      const result = await publishToSocialPlatform(
        { ...baseAccount, platform: 'X' },
        'access-token',
        'Hello world!',
        []
      );

      expect(result).toMatchObject({
        platformPostId: 'tweet-123',
        platformUrl: 'https://x.com/testuser/status/tweet-123',
      });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.twitter.com/2/tweets',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer access-token',
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({ text: 'Hello world!' }),
        })
      );
    });

    it('truncates caption to 280 characters', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ data: { id: 'tweet-123' } }),
      } as Response);

      const longCaption = 'a'.repeat(300);
      await publishToSocialPlatform(
        { ...baseAccount, platform: 'X' },
        'access-token',
        longCaption,
        []
      );

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({ text: 'a'.repeat(280) }),
        })
      );
    });

    it('throws PlatformAuthError on 401/403', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: vi.fn().mockResolvedValue('Unauthorized'),
      } as Response);

      await expect(publishToSocialPlatform(
        { ...baseAccount, platform: 'X' },
        'bad-token',
        'Hello',
        []
      )).rejects.toThrow(PlatformAuthError);
    });

    it('throws generic error on other failures', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: vi.fn().mockResolvedValue('Server error'),
      } as Response);

      await expect(publishToSocialPlatform(
        { ...baseAccount, platform: 'X' },
        'token',
        'Hello',
        []
      )).rejects.toThrow('X API error (500): Server error');
    });

    it('throws when no post ID returned', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ data: {} }),
      } as Response);

      await expect(publishToSocialPlatform(
        { ...baseAccount, platform: 'X' },
        'token',
        'Hello',
        []
      )).rejects.toThrow('X API did not return a post ID');
    });
  });

  describe('publishToInstagram', () => {
    it('publishes image successfully', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ id: 'container-123' }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ id: 'post-123' }),
        } as Response);

      const result = await publishToSocialPlatform(
        { ...baseAccount, platform: 'INSTAGRAM' },
        'access-token',
        'Check out this photo!',
        ['/api/media/ws1/image.jpg']
      );

      expect(result).toMatchObject({
        platformPostId: 'post-123',
        platformUrl: 'https://www.instagram.com/p/post-123/',
      });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('throws when no media provided', async () => {
      await expect(publishToSocialPlatform(
        { ...baseAccount, platform: 'INSTAGRAM' },
        'access-token',
        'No media',
        []
      )).rejects.toThrow('Instagram requires at least one image or video attachment');
    });

    it('throws PlatformAuthError on 401/403', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: vi.fn().mockResolvedValue('Forbidden'),
      } as Response);

      await expect(publishToSocialPlatform(
        { ...baseAccount, platform: 'INSTAGRAM' },
        'bad-token',
        'Caption',
        ['/api/media/ws1/image.jpg']
      )).rejects.toThrow(PlatformAuthError);
    });

    it('resolves relative media URLs', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ id: 'container-123' }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: vi.fn().mockResolvedValue({ id: 'post-123' }),
        } as Response);

      await publishToSocialPlatform(
        { ...baseAccount, platform: 'INSTAGRAM' },
        'access-token',
        'Caption',
        ['/api/media/ws1/image.jpg']
      );

      const call = mockFetch.mock.calls[0];
      const body = call[1].body as URLSearchParams;
      expect(body.get('image_url')).toContain('http://localhost:3001/api/media/ws1/image.jpg');
    });
  });

  describe('publishToFacebook', () => {
    it('publishes post with media', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ post_id: 'fb-post-123' }),
      } as Response);

      const result = await publishToSocialPlatform(
        { ...baseAccount, platform: 'FACEBOOK', platformAccountId: 'page-123' },
        'access-token',
        'Facebook post!',
        ['/api/media/ws1/image.jpg']
      );

      expect(result).toMatchObject({
        platformPostId: 'fb-post-123',
        platformUrl: 'https://www.facebook.com/fb-post-123',
      });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://graph.facebook.com/v19.0/page-123/photos',
        expect.any(Object)
      );
    });

    it('publishes text-only post to feed endpoint', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ id: 'fb-post-456' }),
      } as Response);

      const result = await publishToSocialPlatform(
        { ...baseAccount, platform: 'FACEBOOK', platformAccountId: 'page-123' },
        'access-token',
        'Text only post',
        []
      );

      expect(result.platformPostId).toBe('fb-post-456');
      expect(mockFetch).toHaveBeenCalledWith(
        'https://graph.facebook.com/v19.0/page-123/feed',
        expect.any(Object)
      );
    });

    it('throws PlatformAuthError on auth failure', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: vi.fn().mockResolvedValue('Invalid token'),
      } as Response);

      await expect(publishToSocialPlatform(
        { ...baseAccount, platform: 'FACEBOOK' },
        'bad-token',
        'Hello',
        []
      )).rejects.toThrow(PlatformAuthError);
    });
  });

  describe('publishToLinkedIn', () => {
    it('publishes post with media', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ id: 'linkedin-post-123' }),
      } as Response);

      const result = await publishToSocialPlatform(
        { ...baseAccount, platform: 'LINKEDIN', platformAccountId: 'person-123' },
        'access-token',
        'LinkedIn post!',
        ['/api/media/ws1/image.jpg']
      );

      expect(result).toMatchObject({
        platformPostId: 'linkedin-post-123',
        platformUrl: 'https://www.linkedin.com/feed/update/linkedin-post-123',
      });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.linkedin.com/v2/ugcPosts',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer access-token',
            'Content-Type': 'application/json',
            'X-Restli-Protocol-Version': '2.0.0',
          }),
        })
      );
    });

    it('throws PlatformAuthError on auth failure', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: vi.fn().mockResolvedValue('Access denied'),
      } as Response);

      await expect(publishToSocialPlatform(
        { ...baseAccount, platform: 'LINKEDIN' },
        'bad-token',
        'Hello',
        []
      )).rejects.toThrow(PlatformAuthError);
    });

    it('uses x-restli-id header when id not in response', async () => {
      const response = {
        ok: true,
        json: vi.fn().mockResolvedValue({}),
        headers: new Headers({ 'x-restli-id': 'header-id-123' }),
      };
      mockFetch.mockResolvedValueOnce(response as unknown as Response);

      const result = await publishToSocialPlatform(
        { ...baseAccount, platform: 'LINKEDIN' },
        'token',
        'Hello',
        []
      );

      expect(result.platformPostId).toBe('header-id-123');
    });
  });

  describe('publishToSocialPlatform', () => {
    it('throws for unsupported platform', async () => {
      await expect(publishToSocialPlatform(
        { platform: 'TIKTOK' as any, platformAccountId: '123' },
        'token',
        'Hello',
        []
      )).rejects.toThrow('Unsupported platform: TIKTOK');
    });
  });
});