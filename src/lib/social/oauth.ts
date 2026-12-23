import crypto from 'crypto';

export type SocialPlatform = 'INSTAGRAM' | 'FACEBOOK' | 'LINKEDIN' | 'X';

export interface OAuthPlatformConfig {
  platform: SocialPlatform;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  requiredEnvVars: string[];
}

export interface OAuthProfileResult {
  platformAccountId: string;
  accountName: string;
  accountUsername?: string;
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  scope?: string;
}

export function normalizePlatform(raw: string): SocialPlatform | null {
  const upper = raw.toUpperCase();
  if (upper === 'INSTAGRAM' || upper === 'FACEBOOK' || upper === 'LINKEDIN' || upper === 'X') {
    return upper;
  }
  return null;
}

function getBaseUrl(): string {
  return (process.env.NEXTAUTH_URL || 'http://localhost:3001').replace(/\/$/, '');
}

export function getRequiredEnvVarsForPlatform(platform: SocialPlatform): string[] {
  switch (platform) {
    case 'X':
      return ['X_CLIENT_ID', 'X_CLIENT_SECRET'];
    case 'LINKEDIN':
      return ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'];
    case 'FACEBOOK':
    case 'INSTAGRAM':
      return ['META_APP_ID', 'META_APP_SECRET'];
  }
}

export function getOAuthConfig(platform: SocialPlatform): OAuthPlatformConfig | null {
  const base = getBaseUrl();
  switch (platform) {
    case 'X': {
      const clientId = process.env.X_CLIENT_ID;
      const clientSecret = process.env.X_CLIENT_SECRET;
      if (!clientId || !clientSecret) return null;
      return {
        platform,
        clientId,
        clientSecret,
        redirectUri: process.env.X_REDIRECT_URI || `${base}/api/oauth/x/callback`,
        requiredEnvVars: ['X_CLIENT_ID', 'X_CLIENT_SECRET'],
      };
    }
    case 'LINKEDIN': {
      const clientId = process.env.LINKEDIN_CLIENT_ID;
      const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
      if (!clientId || !clientSecret) return null;
      return {
        platform,
        clientId,
        clientSecret,
        redirectUri: process.env.LINKEDIN_REDIRECT_URI || `${base}/api/oauth/linkedin/callback`,
        requiredEnvVars: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
      };
    }
    case 'FACEBOOK': {
      const clientId = process.env.META_APP_ID;
      const clientSecret = process.env.META_APP_SECRET;
      if (!clientId || !clientSecret) return null;
      return {
        platform,
        clientId,
        clientSecret,
        redirectUri: process.env.META_FACEBOOK_REDIRECT_URI || `${base}/api/oauth/facebook/callback`,
        requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET'],
      };
    }
    case 'INSTAGRAM': {
      const clientId = process.env.META_APP_ID;
      const clientSecret = process.env.META_APP_SECRET;
      if (!clientId || !clientSecret) return null;
      return {
        platform,
        clientId,
        clientSecret,
        redirectUri: process.env.META_INSTAGRAM_REDIRECT_URI || `${base}/api/oauth/instagram/callback`,
        requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET'],
      };
    }
  }
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function buildAuthorizationUrl(
  config: OAuthPlatformConfig,
  state: string,
  codeChallenge?: string
): string {
  switch (config.platform) {
    case 'X': {
      const url = new URL('https://twitter.com/i/oauth2/authorize');
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', config.clientId);
      url.searchParams.set('redirect_uri', config.redirectUri);
      url.searchParams.set('scope', 'tweet.read tweet.write users.read offline.access');
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', codeChallenge || '');
      url.searchParams.set('code_challenge_method', 'S256');
      return url.toString();
    }
    case 'LINKEDIN': {
      const url = new URL('https://www.linkedin.com/oauth/v2/authorization');
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', config.clientId);
      url.searchParams.set('redirect_uri', config.redirectUri);
      url.searchParams.set('scope', 'openid profile email w_member_social');
      url.searchParams.set('state', state);
      return url.toString();
    }
    case 'FACEBOOK': {
      const url = new URL('https://www.facebook.com/v19.0/dialog/oauth');
      url.searchParams.set('client_id', config.clientId);
      url.searchParams.set('redirect_uri', config.redirectUri);
      url.searchParams.set('scope', 'pages_show_list,pages_read_engagement,pages_manage_posts');
      url.searchParams.set('state', state);
      url.searchParams.set('response_type', 'code');
      return url.toString();
    }
    case 'INSTAGRAM': {
      const url = new URL('https://www.facebook.com/v19.0/dialog/oauth');
      url.searchParams.set('client_id', config.clientId);
      url.searchParams.set('redirect_uri', config.redirectUri);
      url.searchParams.set('scope', 'instagram_basic,instagram_content_publish,pages_show_list');
      url.searchParams.set('state', state);
      url.searchParams.set('response_type', 'code');
      return url.toString();
    }
  }
}

export async function exchangeCodeForTokensAndProfile(
  config: OAuthPlatformConfig,
  code: string,
  codeVerifier?: string | null
): Promise<OAuthProfileResult> {
  switch (config.platform) {
    case 'X': {
      const basicAuth = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
      const tokenRes = await fetch('https://api.twitter.com/2/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${basicAuth}`,
        },
        body: new URLSearchParams({
          code,
          grant_type: 'authorization_code',
          redirect_uri: config.redirectUri,
          code_verifier: codeVerifier || '',
        }),
      });
      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        throw new Error(`X OAuth token exchange failed: ${errText}`);
      }
      const tokenData = await tokenRes.json();
      const userRes = await fetch('https://api.twitter.com/2/users/me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!userRes.ok) {
        throw new Error('Failed to fetch X user profile');
      }
      const userData = await userRes.json();
      return {
        platformAccountId: userData.data.id,
        accountName: userData.data.name,
        accountUsername: userData.data.username,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresIn: tokenData.expires_in,
        scope: tokenData.scope,
      };
    }

    case 'LINKEDIN': {
      const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: config.redirectUri,
          client_id: config.clientId,
          client_secret: config.clientSecret,
        }),
      });
      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        throw new Error(`LinkedIn OAuth token exchange failed: ${errText}`);
      }
      const tokenData = await tokenRes.json();
      const profileRes = await fetch('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!profileRes.ok) {
        throw new Error('Failed to fetch LinkedIn user profile');
      }
      const profile = await profileRes.json();
      return {
        platformAccountId: profile.sub,
        accountName: profile.name || `${profile.given_name || ''} ${profile.family_name || ''}`.trim() || 'LinkedIn Member',
        accountUsername: profile.email,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresIn: tokenData.expires_in,
        scope: tokenData.scope,
      };
    }

    case 'FACEBOOK':
    case 'INSTAGRAM': {
      const tokenUrl = new URL('https://graph.facebook.com/v19.0/oauth/access_token');
      tokenUrl.searchParams.set('client_id', config.clientId);
      tokenUrl.searchParams.set('redirect_uri', config.redirectUri);
      tokenUrl.searchParams.set('client_secret', config.clientSecret);
      tokenUrl.searchParams.set('code', code);

      const tokenRes = await fetch(tokenUrl.toString());
      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        throw new Error(`Meta OAuth token exchange failed: ${errText}`);
      }
      const shortToken = await tokenRes.json();

      // Exchange for long-lived user token
      const llUrl = new URL('https://graph.facebook.com/v19.0/oauth/access_token');
      llUrl.searchParams.set('grant_type', 'fb_exchange_token');
      llUrl.searchParams.set('client_id', config.clientId);
      llUrl.searchParams.set('client_secret', config.clientSecret);
      llUrl.searchParams.set('fb_exchange_token', shortToken.access_token);
      const llRes = await fetch(llUrl.toString());
      const llData = llRes.ok ? await llRes.json() : shortToken;
      const userAccessToken = llData.access_token || shortToken.access_token;

      if (config.platform === 'FACEBOOK') {
        const pagesRes = await fetch(
          `https://graph.facebook.com/v19.0/me/accounts?fields=id,name,username,access_token&access_token=${encodeURIComponent(userAccessToken)}`
        );
        const pagesData = pagesRes.ok ? await pagesRes.json() : { data: [] };
        const page = pagesData.data?.[0];
        if (page) {
          return {
            platformAccountId: page.id,
            accountName: page.name,
            accountUsername: page.username,
            accessToken: page.access_token || userAccessToken,
            expiresIn: llData.expires_in,
            scope: 'pages_manage_posts',
          };
        }
        const meRes = await fetch(
          `https://graph.facebook.com/v19.0/me?fields=id,name&access_token=${encodeURIComponent(userAccessToken)}`
        );
        if (!meRes.ok) throw new Error('Failed to fetch Facebook profile');
        const me = await meRes.json();
        return {
          platformAccountId: me.id,
          accountName: me.name,
          accessToken: userAccessToken,
          expiresIn: llData.expires_in,
        };
      }

      // INSTAGRAM: resolve linked Instagram Business Account via Facebook Pages
      const igPagesRes = await fetch(
        `https://graph.facebook.com/v19.0/me/accounts?fields=id,name,instagram_business_account{id,username,name}&access_token=${encodeURIComponent(userAccessToken)}`
      );
      if (!igPagesRes.ok) {
        throw new Error('Failed to query Meta pages for Instagram Business Account');
      }
      const igPages = await igPagesRes.json();
      const pageWithIg = (igPages.data || []).find((p: any) => p.instagram_business_account);
      if (!pageWithIg?.instagram_business_account) {
        throw new Error('No Instagram Business or Creator account linked to your Facebook Pages');
      }
      const ig = pageWithIg.instagram_business_account;
      return {
        platformAccountId: ig.id,
        accountName: ig.name || ig.username || 'Instagram Business',
        accountUsername: ig.username,
        accessToken: userAccessToken,
        expiresIn: llData.expires_in,
        scope: 'instagram_basic,instagram_content_publish',
      };
    }
  }
}
