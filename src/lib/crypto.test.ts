import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { encryptToken, decryptToken, sanitizeSocialAccount } from './crypto';

describe('Crypto utilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ENCRYPTION_KEY = '0000000000000000000000000000000000000000000000000000000000000000';
    process.env.NEXTAUTH_SECRET = 'test-secret-key-for-testing-purposes-only-32chars';
  });

  afterEach(() => {
    delete process.env.ENCRYPTION_KEY;
    delete process.env.NEXTAUTH_SECRET;
  });

  describe('encryptToken', () => {
    it('encrypts a token string', () => {
      const result = encryptToken('my-secret-token');
      
      expect(result).toBeDefined();
      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
      expect(result.startsWith('enc:v1:')).toBe(true);
    });

    it('returns the original value for null/undefined/empty', () => {
      expect(encryptToken(null as any)).toBeNull();
      expect(encryptToken(undefined as any)).toBeUndefined();
      expect(encryptToken('')).toBe('');
    });
  });

  describe('decryptToken', () => {
    it('decrypts a token string', () => {
      const encrypted = encryptToken('my-secret-token');
      const result = decryptToken(encrypted);
      
      expect(result).toBe('my-secret-token');
    });

    it('returns null for null/undefined', () => {
      expect(decryptToken(null as any)).toBeNull();
      expect(decryptToken(undefined as any)).toBeNull();
    });

    it('returns null for empty string', () => {
      expect(decryptToken('')).toBeNull();
    });

    it('returns the original string for non-encrypted data', () => {
      expect(decryptToken('invalid-data')).toBe('invalid-data');
    });
  });

  describe('sanitizeSocialAccount', () => {
    it('removes sensitive fields from account', () => {
      const account = {
        id: 'account-1',
        workspaceId: 'ws-1',
        platform: 'X',
        platformAccountId: '12345',
        accountName: 'Test Account',
        accountUsername: 'testuser',
        accessToken: 'encrypted-token',
        refreshToken: 'encrypted-refresh',
        tokenExpiresAt: new Date('2024-12-31'),
        scope: 'tweet.read tweet.write',
        status: 'CONNECTED',
        ownerId: 'user-1',
        createdAt: new Date('2024-01-01'),
        updatedAt: new Date('2024-01-01'),
        owner: { id: 'user-1', name: 'Owner', email: 'owner@test.com', image: null },
        permissions: [],
      };

      const sanitized = sanitizeSocialAccount(account);

      expect(sanitized).not.toHaveProperty('accessToken');
      expect(sanitized).not.toHaveProperty('refreshToken');
      expect(sanitized).toHaveProperty('id', 'account-1');
      expect(sanitized).toHaveProperty('platform', 'X');
      expect(sanitized).toHaveProperty('accountName', 'Test Account');
      expect(sanitized).toHaveProperty('tokenExpiresAt');
      expect(sanitized).toHaveProperty('owner');
    });

    it('handles account without owner', () => {
      const account = {
        id: 'account-1',
        workspaceId: 'ws-1',
        platform: 'X',
        platformAccountId: '12345',
        accountName: 'Test Account',
        accountUsername: 'testuser',
        accessToken: 'encrypted-token',
        refreshToken: null,
        tokenExpiresAt: null,
        scope: null,
        status: 'CONNECTED',
        ownerId: 'user-1',
        createdAt: new Date(),
        updatedAt: new Date(),
        owner: null,
        permissions: [],
      };

      const sanitized = sanitizeSocialAccount(account as any);

      expect(sanitized).not.toHaveProperty('accessToken');
      expect(sanitized).not.toHaveProperty('refreshToken');
    });
  });
});