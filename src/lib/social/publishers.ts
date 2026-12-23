export interface PublishResult {
  platformPostId: string;
  platformUrl?: string;
}

export class PlatformAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlatformAuthError';
  }
}

function resolvePublicMediaUrl(url: string): string {
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  const base = (process.env.NEXTAUTH_URL || 'http://localhost:3001').replace(/\/$/, '');
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}

export async function publishToSocialPlatform(
  account: {
    platform: string;
    platformAccountId: string;
    accountUsername?: string | null;
  },
  accessToken: string,
  caption: string,
  mediaUrls: string[]
): Promise<PublishResult> {
  switch (account.platform) {
    case 'X':
      return publishToX(account, accessToken, caption);
    case 'INSTAGRAM':
      return publishToInstagram(account, accessToken, caption, mediaUrls);
    case 'FACEBOOK':
      return publishToFacebook(account, accessToken, caption, mediaUrls);
    case 'LINKEDIN':
      return publishToLinkedIn(account, accessToken, caption, mediaUrls);
    default:
      throw new Error(`Unsupported platform: ${account.platform}`);
  }
}

async function publishToX(
  account: { accountUsername?: string | null },
  accessToken: string,
  caption: string
): Promise<PublishResult> {
  const response = await fetch('https://api.twitter.com/2/tweets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: caption.slice(0, 280),
    }),
  });

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text();
    throw new PlatformAuthError(`X authorization failed (${response.status}): ${errBody}`);
  }

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`X API error (${response.status}): ${errBody}`);
  }

  const data = await response.json();
  const tweetId = data?.data?.id;
  if (!tweetId) {
    throw new Error('X API did not return a post ID');
  }
  const handle = account.accountUsername?.replace(/^@/, '') || 'i/web';
  return {
    platformPostId: tweetId,
    platformUrl: `https://x.com/${handle}/status/${tweetId}`,
  };
}

async function publishToInstagram(
  account: { platformAccountId: string },
  accessToken: string,
  caption: string,
  mediaUrls: string[]
): Promise<PublishResult> {
  if (mediaUrls.length === 0) {
    throw new Error('Instagram requires at least one image or video attachment');
  }

  const igUserId = account.platformAccountId || 'me';
  const publicUrl = resolvePublicMediaUrl(mediaUrls[0]);

  const containerParams = new URLSearchParams({
    image_url: publicUrl,
    caption,
    access_token: accessToken,
  });

  const mediaResponse = await fetch(
    `https://graph.facebook.com/v19.0/${encodeURIComponent(igUserId)}/media`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: containerParams,
    }
  );

  if (mediaResponse.status === 401 || mediaResponse.status === 403) {
    const errBody = await mediaResponse.text();
    throw new PlatformAuthError(`Instagram authorization failed: ${errBody}`);
  }

  if (!mediaResponse.ok) {
    const errBody = await mediaResponse.text();
    throw new Error(`Instagram media container error: ${errBody}`);
  }

  const mediaData = await mediaResponse.json();
  const publishParams = new URLSearchParams({
    creation_id: mediaData.id,
    access_token: accessToken,
  });

  const publishResponse = await fetch(
    `https://graph.facebook.com/v19.0/${encodeURIComponent(igUserId)}/media_publish`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: publishParams,
    }
  );

  if (!publishResponse.ok) {
    const errBody = await publishResponse.text();
    throw new Error(`Instagram publish error: ${errBody}`);
  }

  const publishData = await publishResponse.json();
  return {
    platformPostId: publishData.id,
    platformUrl: `https://www.instagram.com/p/${publishData.id}/`,
  };
}

async function publishToFacebook(
  account: { platformAccountId: string },
  accessToken: string,
  caption: string,
  mediaUrls: string[]
): Promise<PublishResult> {
  const pageId = account.platformAccountId || 'me';
  const hasMedia = mediaUrls.length > 0;
  const endpoint = hasMedia
    ? `https://graph.facebook.com/v19.0/${encodeURIComponent(pageId)}/photos`
    : `https://graph.facebook.com/v19.0/${encodeURIComponent(pageId)}/feed`;

  const body = new URLSearchParams({ access_token: accessToken });
  if (hasMedia) {
    body.set('url', resolvePublicMediaUrl(mediaUrls[0]));
    body.set('caption', caption);
  } else {
    body.set('message', caption);
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text();
    throw new PlatformAuthError(`Facebook authorization failed: ${errBody}`);
  }

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Facebook API error: ${errBody}`);
  }

  const data = await response.json();
  const postId = data.post_id || data.id;
  return {
    platformPostId: postId,
    platformUrl: `https://www.facebook.com/${postId}`,
  };
}

async function publishToLinkedIn(
  account: { platformAccountId: string },
  accessToken: string,
  caption: string,
  mediaUrls: string[]
): Promise<PublishResult> {
  const payload: Record<string, unknown> = {
    author: `urn:li:person:${account.platformAccountId}`,
    lifecycleState: 'PUBLISHED',
    specificContent: {
      'com.linkedin.ugc.ShareContent': {
        shareCommentary: { text: caption },
        shareMediaCategory: mediaUrls.length > 0 ? 'ARTICLE' : 'NONE',
        ...(mediaUrls.length > 0 && {
          media: mediaUrls.map((url) => ({
            status: 'READY',
            originalUrl: resolvePublicMediaUrl(url),
          })),
        }),
      },
    },
    visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
  };

  const response = await fetch('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify(payload),
  });

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text();
    throw new PlatformAuthError(`LinkedIn authorization failed: ${errBody}`);
  }

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`LinkedIn API error: ${errBody}`);
  }

  const data = await response.json();
  const postId = data.id || response.headers.get('x-restli-id') || '';
  return {
    platformPostId: postId,
    platformUrl: `https://www.linkedin.com/feed/update/${postId}`,
  };
}
