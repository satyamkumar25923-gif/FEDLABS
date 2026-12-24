import { prisma } from './prisma';

export type WorkspaceRoleName = 'ADMIN' | 'MARKETING_MANAGER' | 'CONTENT_CREATOR' | 'REVIEWER';

export type PermissionKey =
  | 'manageMembers'
  | 'manageRoles'
  | 'manageSocialAccounts'
  | 'manageContent'
  | 'createContent'
  | 'editAssignedContent'
  | 'submitForApproval'
  | 'approvePosts'
  | 'rejectPosts'
  | 'schedulePosts'
  | 'publishPosts'
  | 'reviewCalendar'
  | 'viewActivityLog'
  | 'manageSettings'
  | 'manageCampaigns'
  | 'uploadMedia'
  | 'addFeedback';

export type PermissionMap = Partial<Record<PermissionKey, boolean>>;

export const PERMISSION_CATALOG: Array<{
  key: PermissionKey;
  name: string;
  description: string;
  category: 'workspace' | 'team' | 'accounts' | 'content' | 'publishing';
}> = [
  { key: 'manageMembers', name: 'Manage Members', description: 'Invite, remove, and update team member roles', category: 'team' },
  { key: 'manageRoles', name: 'Manage Roles & Permissions', description: 'Customize workspace roles and member permissions', category: 'team' },
  { key: 'manageSocialAccounts', name: 'Manage Social Accounts', description: 'Connect, disconnect, and assign social media accounts', category: 'accounts' },
  { key: 'manageContent', name: 'Manage All Content', description: 'Edit and delete any post in the workspace', category: 'content' },
  { key: 'createContent', name: 'Create Content', description: 'Create drafts and upload media attachments', category: 'content' },
  { key: 'editAssignedContent', name: 'Edit Own Content', description: 'Edit and resubmit own drafts and rejected posts', category: 'content' },
  { key: 'uploadMedia', name: 'Upload Media', description: 'Upload images and videos to posts', category: 'content' },
  { key: 'submitForApproval', name: 'Submit for Approval', description: 'Submit posts to reviewers for approval', category: 'content' },
  { key: 'approvePosts', name: 'Approve Posts', description: 'Approve posts pending review', category: 'content' },
  { key: 'rejectPosts', name: 'Reject Posts', description: 'Reject posts and request modifications', category: 'content' },
  { key: 'addFeedback', name: 'Add Review Feedback', description: 'Comment and add review feedback on posts', category: 'content' },
  { key: 'schedulePosts', name: 'Schedule Posts', description: 'Schedule and reschedule approved posts', category: 'publishing' },
  { key: 'publishPosts', name: 'Publish Posts', description: 'Trigger or manage post publishing', category: 'publishing' },
  { key: 'reviewCalendar', name: 'View Content Calendar', description: 'Access shared content calendar and campaigns', category: 'publishing' },
  { key: 'manageCampaigns', name: 'Manage Campaigns', description: 'Coordinate marketing campaigns across channels', category: 'publishing' },
  { key: 'viewActivityLog', name: 'View Activity Log', description: 'Audit workspace activity history', category: 'workspace' },
  { key: 'manageSettings', name: 'Manage Settings', description: 'Update workspace configuration and settings', category: 'workspace' },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<WorkspaceRoleName, Record<PermissionKey, boolean>> = {
  ADMIN: {
    manageMembers: true,
    manageRoles: true,
    manageSocialAccounts: true,
    manageContent: true,
    createContent: true,
    editAssignedContent: true,
    uploadMedia: true,
    submitForApproval: true,
    approvePosts: true,
    rejectPosts: true,
    addFeedback: true,
    schedulePosts: true,
    publishPosts: true,
    reviewCalendar: true,
    manageCampaigns: true,
    viewActivityLog: true,
    manageSettings: true,
  },
  MARKETING_MANAGER: {
    manageMembers: false,
    manageRoles: false,
    manageSocialAccounts: false,
    manageContent: false,
    createContent: true,
    editAssignedContent: true,
    uploadMedia: true,
    submitForApproval: true,
    approvePosts: false,
    rejectPosts: false,
    addFeedback: true,
    schedulePosts: true,
    publishPosts: true,
    reviewCalendar: true,
    manageCampaigns: true,
    viewActivityLog: false,
    manageSettings: false,
  },
  CONTENT_CREATOR: {
    manageMembers: false,
    manageRoles: false,
    manageSocialAccounts: false,
    manageContent: false,
    createContent: true,
    editAssignedContent: true,
    uploadMedia: true,
    submitForApproval: true,
    approvePosts: false,
    rejectPosts: false,
    addFeedback: true,
    schedulePosts: false,
    publishPosts: false,
    reviewCalendar: true,
    manageCampaigns: false,
    viewActivityLog: false,
    manageSettings: false,
  },
  REVIEWER: {
    manageMembers: false,
    manageRoles: false,
    manageSocialAccounts: false,
    manageContent: false,
    createContent: false,
    editAssignedContent: false,
    uploadMedia: false,
    submitForApproval: false,
    approvePosts: true,
    rejectPosts: true,
    addFeedback: true,
    schedulePosts: false,
    publishPosts: false,
    reviewCalendar: true,
    manageCampaigns: false,
    viewActivityLog: false,
    manageSettings: false,
  },
};

const ROLE_DESCRIPTIONS: Record<WorkspaceRoleName, string> = {
  ADMIN: 'Full workspace access',
  MARKETING_MANAGER: 'Manage marketing campaigns, schedule posts, and manage assigned accounts',
  CONTENT_CREATOR: 'Create posts, upload media, edit own content, and submit for approval',
  REVIEWER: 'Review submitted content, approve or reject posts, and provide feedback',
};

let permissionsCatalogSeeded = false;

export async function ensurePermissionCatalog() {
  if (permissionsCatalogSeeded) return;
  await Promise.all(
    PERMISSION_CATALOG.map((perm) =>
      prisma.permission.upsert({
        where: { key: perm.key },
        update: { name: perm.name, description: perm.description, category: perm.category },
        create: perm,
      })
    )
  );
  permissionsCatalogSeeded = true;
}

export async function ensureWorkspaceRoles(workspaceId: string) {
  await ensurePermissionCatalog();
  const existing = await prisma.role.findMany({ where: { workspaceId } });
  const existingNames = new Set(existing.map((r) => r.name));

  const missingRoles = (Object.keys(DEFAULT_ROLE_PERMISSIONS) as WorkspaceRoleName[]).filter(
    (name) => !existingNames.has(name)
  );

  if (missingRoles.length > 0) {
    await prisma.role.createMany({
      data: missingRoles.map((name) => ({
        workspaceId,
        name,
        description: ROLE_DESCRIPTIONS[name],
        permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS[name]),
        isSystem: true,
      })),
    });
  }
}

export function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Computes effective permissions by merging workspace Role permissions with per-member overrides.
 */
export async function getEffectivePermissions(
  workspaceId: string,
  member: { role: string; permissions: string }
): Promise<Record<PermissionKey, boolean>> {
  const defaults =
    DEFAULT_ROLE_PERMISSIONS[member.role as WorkspaceRoleName] ??
    DEFAULT_ROLE_PERMISSIONS.CONTENT_CREATOR;

  const roleRecord = await prisma.role.findUnique({
    where: { workspaceId_name: { workspaceId, name: member.role } },
  });

  const rolePerms = roleRecord
    ? safeParseJson<PermissionMap>(roleRecord.permissions, {})
    : {};
  const memberOverrides = safeParseJson<PermissionMap>(member.permissions, {});

  const resolved = { ...defaults };
  for (const [k, v] of Object.entries(rolePerms)) {
    if (typeof v === 'boolean') {
      resolved[k as PermissionKey] = v;
    }
  }
  for (const [k, v] of Object.entries(memberOverrides)) {
    if (typeof v === 'boolean') {
      resolved[k as PermissionKey] = v;
    }
  }
  return resolved;
}

export async function hasWorkspacePermission(
  workspaceId: string,
  userId: string,
  permission: PermissionKey
) {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    include: { workspace: true },
  });
  if (!member) {
    return { allowed: false, member: null, permissions: null };
  }
  const permissions = await getEffectivePermissions(workspaceId, member);
  return {
    allowed: member.role === 'ADMIN' ? permissions[permission] !== false : Boolean(permissions[permission]),
    member,
    permissions,
  };
}

/**
 * Checks whether a workspace member can access a social account at the required level.
 * Admins with manageSocialAccounts have full access; all other members require explicit
 * AccountPermission or account ownership.
 */
export async function canAccessSocialAccount(
  workspaceId: string,
  userId: string,
  member: { role: string; permissions: string },
  socialAccountId: string,
  level: 'canRead' | 'canWrite' | 'canPublish' | 'canManage'
): Promise<{ allowed: boolean; account: Awaited<ReturnType<typeof prisma.socialAccount.findUnique>> }> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });
  if (!account || account.workspaceId !== workspaceId) {
    return { allowed: false, account: null };
  }

  const perms = await getEffectivePermissions(workspaceId, member);
  if (member.role === 'ADMIN' || perms.manageSocialAccounts) {
    return { allowed: true, account };
  }

  if (account.ownerId === userId) {
    return { allowed: true, account };
  }

  const accountPerm = await prisma.accountPermission.findUnique({
    where: { socialAccountId_userId: { socialAccountId, userId } },
  });

  if (!accountPerm) {
    return { allowed: false, account };
  }

  return { allowed: Boolean(accountPerm[level]), account };
}
