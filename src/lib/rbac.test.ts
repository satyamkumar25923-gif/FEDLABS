import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  safeParseJson,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_CATALOG,
  getEffectivePermissions,
  hasWorkspacePermission,
  canAccessSocialAccount,
} from './rbac';
import { prisma } from './prisma';

vi.mock('./prisma', () => ({
  prisma: {
    role: { findUnique: vi.fn() },
    accountPermission: { findUnique: vi.fn() },
    socialAccount: { findUnique: vi.fn() },
    workspaceMember: { findUnique: vi.fn() },
  },
}));

const mockPrisma = vi.mocked(prisma);

describe('RBAC utilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('safeParseJson', () => {
    it('returns fallback for null/undefined', () => {
      expect(safeParseJson(null, 'default')).toBe('default');
      expect(safeParseJson(undefined, 123)).toBe(123);
    });

    it('parses valid JSON', () => {
      expect(safeParseJson('{"key": "value"}', {})).toEqual({ key: 'value' });
      expect(safeParseJson('[1, 2, 3]', [])).toEqual([1, 2, 3]);
    });

    it('returns fallback for invalid JSON', () => {
      expect(safeParseJson('invalid', 'fallback')).toBe('fallback');
      expect(safeParseJson('{', [])).toEqual([]);
    });
  });

  describe('DEFAULT_ROLE_PERMISSIONS', () => {
    it('ADMIN has all permissions', () => {
      const adminPerms = DEFAULT_ROLE_PERMISSIONS.ADMIN;
      expect(adminPerms.manageMembers).toBe(true);
      expect(adminPerms.manageRoles).toBe(true);
      expect(adminPerms.manageSocialAccounts).toBe(true);
      expect(adminPerms.createContent).toBe(true);
      expect(adminPerms.approvePosts).toBe(true);
      expect(adminPerms.schedulePosts).toBe(true);
      expect(adminPerms.publishPosts).toBe(true);
    });

    it('MARKETING_MANAGER has limited permissions', () => {
      const mgrPerms = DEFAULT_ROLE_PERMISSIONS.MARKETING_MANAGER;
      expect(mgrPerms.manageMembers).toBe(false);
      expect(mgrPerms.manageRoles).toBe(false);
      expect(mgrPerms.createContent).toBe(true);
      expect(mgrPerms.schedulePosts).toBe(true);
      expect(mgrPerms.publishPosts).toBe(true);
      expect(mgrPerms.approvePosts).toBe(false);
    });

    it('CONTENT_CREATOR has basic permissions', () => {
      const creatorPerms = DEFAULT_ROLE_PERMISSIONS.CONTENT_CREATOR;
      expect(creatorPerms.createContent).toBe(true);
      expect(creatorPerms.uploadMedia).toBe(true);
      expect(creatorPerms.submitForApproval).toBe(true);
      expect(creatorPerms.schedulePosts).toBe(false);
      expect(creatorPerms.approvePosts).toBe(false);
    });

    it('REVIEWER has review permissions only', () => {
      const reviewerPerms = DEFAULT_ROLE_PERMISSIONS.REVIEWER;
      expect(reviewerPerms.createContent).toBe(false);
      expect(reviewerPerms.approvePosts).toBe(true);
      expect(reviewerPerms.rejectPosts).toBe(true);
      expect(reviewerPerms.addFeedback).toBe(true);
      expect(reviewerPerms.schedulePosts).toBe(false);
    });
  });

  describe('PERMISSION_CATALOG', () => {
    it('contains all permission keys', () => {
      const keys = PERMISSION_CATALOG.map(p => p.key);
      expect(keys).toContain('manageMembers');
      expect(keys).toContain('manageSocialAccounts');
      expect(keys).toContain('createContent');
      expect(keys).toContain('approvePosts');
      expect(keys).toContain('schedulePosts');
      expect(keys).toContain('publishPosts');
    });

    it('each permission has required fields', () => {
      PERMISSION_CATALOG.forEach(perm => {
        expect(perm.key).toBeDefined();
        expect(perm.name).toBeDefined();
        expect(perm.description).toBeDefined();
        expect(perm.category).toBeDefined();
      });
    });
  });

  describe('getEffectivePermissions', () => {
    const mockMember = {
      role: 'CONTENT_CREATOR',
      permissions: '{}',
    };

    it('returns default role permissions when no overrides', async () => {
      mockPrisma.role.findUnique.mockResolvedValue(null);

      const perms = await getEffectivePermissions('workspace-1', mockMember);

      expect(perms.createContent).toBe(true);
      expect(perms.uploadMedia).toBe(true);
      expect(perms.schedulePosts).toBe(false);
    });

    it('merges role permissions with defaults', async () => {
      mockPrisma.role.findUnique.mockResolvedValue({
        permissions: JSON.stringify({ schedulePosts: true, approvePosts: true }),
      });

      const perms = await getEffectivePermissions('workspace-1', mockMember);

      expect(perms.schedulePosts).toBe(true);
      expect(perms.approvePosts).toBe(true);
      expect(perms.createContent).toBe(true);
    });

    it('applies member permission overrides', async () => {
      const memberWithOverrides = {
        ...mockMember,
        permissions: JSON.stringify({ uploadMedia: false, publishPosts: true }),
      };
      mockPrisma.role.findUnique.mockResolvedValue(null);

      const perms = await getEffectivePermissions('workspace-1', memberWithOverrides);

      expect(perms.uploadMedia).toBe(false);
      expect(perms.publishPosts).toBe(true);
    });

    it('member overrides take precedence over role', async () => {
      const memberWithOverrides = {
        role: 'MARKETING_MANAGER' as const,
        permissions: JSON.stringify({ schedulePosts: false }),
      };
      mockPrisma.role.findUnique.mockResolvedValue({
        permissions: JSON.stringify({ schedulePosts: true }),
      });

      const perms = await getEffectivePermissions('workspace-1', memberWithOverrides);

      expect(perms.schedulePosts).toBe(false);
    });
  });

  describe('hasWorkspacePermission', () => {
    it('returns allowed false when member not found', async () => {
      mockPrisma.workspaceMember.findUnique.mockResolvedValue(null);

      const result = await hasWorkspacePermission('ws-1', 'user-1', 'createContent');

      expect(result.allowed).toBe(false);
      expect(result.member).toBeNull();
    });

    it('returns allowed true for ADMIN with permission', async () => {
      mockPrisma.workspaceMember.findUnique.mockResolvedValue({
        workspaceId: 'ws-1',
        userId: 'user-1',
        role: 'ADMIN',
        permissions: '{}',
        workspace: { id: 'ws-1', name: 'Test' },
      });
      mockPrisma.role.findUnique.mockResolvedValue(null);

      const result = await hasWorkspacePermission('ws-1', 'user-1', 'manageMembers');

      expect(result.allowed).toBe(true);
      expect(result.member?.role).toBe('ADMIN');
    });

    it('returns allowed false for ADMIN without permission', async () => {
      mockPrisma.workspaceMember.findUnique.mockResolvedValue({
        workspaceId: 'ws-1',
        userId: 'user-1',
        role: 'ADMIN',
        permissions: '{}',
        workspace: { id: 'ws-1', name: 'Test' },
      });
      mockPrisma.role.findUnique.mockResolvedValue({
        permissions: JSON.stringify({ manageMembers: false }),
      });

      const result = await hasWorkspacePermission('ws-1', 'user-1', 'manageMembers');

      expect(result.allowed).toBe(false);
    });

    it('returns allowed true for non-admin with permission', async () => {
      mockPrisma.workspaceMember.findUnique.mockResolvedValue({
        workspaceId: 'ws-1',
        userId: 'user-1',
        role: 'CONTENT_CREATOR',
        permissions: '{}',
        workspace: { id: 'ws-1', name: 'Test' },
      });
      mockPrisma.role.findUnique.mockResolvedValue(null);

      const result = await hasWorkspacePermission('ws-1', 'user-1', 'createContent');

      expect(result.allowed).toBe(true);
    });
  });

  describe('canAccessSocialAccount', () => {
    const mockMember = {
      role: 'CONTENT_CREATOR',
      permissions: '{}',
    };

    it('returns allowed false when account not found', async () => {
      mockPrisma.socialAccount.findUnique.mockResolvedValue(null);

      const result = await canAccessSocialAccount('ws-1', 'user-1', mockMember, 'account-1', 'canRead');

      expect(result.allowed).toBe(false);
      expect(result.account).toBeNull();
    });

    it('returns allowed false when account belongs to different workspace', async () => {
      mockPrisma.socialAccount.findUnique.mockResolvedValue({
        id: 'account-1',
        workspaceId: 'ws-2',
      });

      const result = await canAccessSocialAccount('ws-1', 'user-1', mockMember, 'account-1', 'canRead');

      expect(result.allowed).toBe(false);
    });

    it('returns allowed true for ADMIN', async () => {
      mockPrisma.socialAccount.findUnique.mockResolvedValue({
        id: 'account-1',
        workspaceId: 'ws-1',
      });
      mockPrisma.role.findUnique.mockResolvedValue(null);

      const adminMember = { ...mockMember, role: 'ADMIN' as const };
      const result = await canAccessSocialAccount('ws-1', 'user-1', adminMember, 'account-1', 'canManage');

      expect(result.allowed).toBe(true);
    });

    it('returns allowed true for account owner', async () => {
      mockPrisma.socialAccount.findUnique.mockResolvedValue({
        id: 'account-1',
        workspaceId: 'ws-1',
        ownerId: 'user-1',
      });
      mockPrisma.role.findUnique.mockResolvedValue(null);

      const result = await canAccessSocialAccount('ws-1', 'user-1', mockMember, 'account-1', 'canManage');

      expect(result.allowed).toBe(true);
    });

    it('checks account permission for non-owner', async () => {
      mockPrisma.socialAccount.findUnique.mockResolvedValue({
        id: 'account-1',
        workspaceId: 'ws-1',
        ownerId: 'other-user',
      });
      mockPrisma.role.findUnique.mockResolvedValue(null);
      mockPrisma.accountPermission.findUnique.mockResolvedValue({
        canRead: true,
        canWrite: true,
        canPublish: false,
        canManage: false,
      });

      const result = await canAccessSocialAccount('ws-1', 'user-1', mockMember, 'account-1', 'canWrite');

      expect(result.allowed).toBe(true);
    });

    it('returns allowed false when permission level not granted', async () => {
      mockPrisma.socialAccount.findUnique.mockResolvedValue({
        id: 'account-1',
        workspaceId: 'ws-1',
        ownerId: 'other-user',
      });
      mockPrisma.role.findUnique.mockResolvedValue(null);
      mockPrisma.accountPermission.findUnique.mockResolvedValue({
        canRead: true,
        canWrite: false,
        canPublish: false,
        canManage: false,
      });

      const result = await canAccessSocialAccount('ws-1', 'user-1', mockMember, 'account-1', 'canPublish');

      expect(result.allowed).toBe(false);
    });

    it('returns allowed false when no account permission exists', async () => {
      mockPrisma.socialAccount.findUnique.mockResolvedValue({
        id: 'account-1',
        workspaceId: 'ws-1',
        ownerId: 'other-user',
      });
      mockPrisma.role.findUnique.mockResolvedValue(null);
      mockPrisma.accountPermission.findUnique.mockResolvedValue(null);

      const result = await canAccessSocialAccount('ws-1', 'user-1', mockMember, 'account-1', 'canRead');

      expect(result.allowed).toBe(false);
    });
  });
});