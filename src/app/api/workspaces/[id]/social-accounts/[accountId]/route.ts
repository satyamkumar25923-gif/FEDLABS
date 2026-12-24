import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createActivityLog, createNotification, getWorkspaceMember } from '@/lib/auth-utils';
import { encryptToken, sanitizeSocialAccount } from '@/lib/crypto';
import { canAccessSocialAccount, hasWorkspacePermission } from '@/lib/rbac';
import { z } from 'zod';

const updateAccountSchema = z.object({
  accountName: z.string().trim().min(1).optional(),
  status: z.enum(['CONNECTED', 'DISCONNECTED', 'EXPIRED', 'ERROR']).optional(),
  accessToken: z.string().trim().min(1).optional(),
  refreshToken: z.string().trim().optional(),
  tokenExpiresAt: z.string().datetime().optional(),
});

const assignPermissionSchema = z.object({
  userId: z.string().min(1),
  canRead: z.boolean().default(true),
  canWrite: z.boolean().default(false),
  canPublish: z.boolean().default(false),
  canManage: z.boolean().default(false),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; accountId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, accountId } = await params;

    const member = await getWorkspaceMember(id, session.user.id);
    if (!member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }

    const accessCheck = await canAccessSocialAccount(id, session.user.id, member, accountId, 'canManage');
    if (!accessCheck.account) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    if (!accessCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    const body = await request.json();
    const validated = updateAccountSchema.parse(body);

    const updatedAccount = await prisma.socialAccount.update({
      where: { id: accountId },
      data: {
        accountName: validated.accountName,
        status: validated.status,
        accessToken: validated.accessToken ? encryptToken(validated.accessToken) : undefined,
        refreshToken: validated.refreshToken ? encryptToken(validated.refreshToken) : undefined,
        tokenExpiresAt: validated.tokenExpiresAt ? new Date(validated.tokenExpiresAt) : undefined,
      },
      include: {
        owner: {
          select: { id: true, name: true, email: true, image: true },
        },
      },
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'SOCIAL_ACCOUNT_CONNECTED',
      action: `Updated ${accessCheck.account.platform} account: ${updatedAccount.accountName}`,
      resourceType: 'socialAccount',
      resourceId: accountId,
      metadata: {
        accountName: validated.accountName,
        status: validated.status,
        tokenRotated: Boolean(validated.accessToken),
      },
    });

    return NextResponse.json(sanitizeSocialAccount(updatedAccount));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error updating social account:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; accountId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, accountId } = await params;

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageSocialAccounts');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to disconnect accounts' }, { status: 403 });
    }

    const account = await prisma.socialAccount.findUnique({
      where: { id: accountId },
    });

    if (!account || account.workspaceId !== id) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    await prisma.socialAccount.delete({ where: { id: accountId } });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'SOCIAL_ACCOUNT_DISCONNECTED',
      action: `Disconnected ${account.platform} account: ${account.accountName}`,
      resourceType: 'socialAccount',
      resourceId: accountId,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error disconnecting social account:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; accountId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, accountId } = await params;

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageSocialAccounts');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Only admins can manage account permissions' }, { status: 403 });
    }

    const account = await prisma.socialAccount.findUnique({
      where: { id: accountId },
    });

    if (!account || account.workspaceId !== id) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    const body = await request.json();
    const validated = assignPermissionSchema.parse(body);

    const targetMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: id, userId: validated.userId } },
    });

    if (!targetMember) {
      return NextResponse.json({ error: 'User is not a member of this workspace' }, { status: 400 });
    }

    // If all permissions are revoked, delete the permission row
    if (!validated.canRead && !validated.canWrite && !validated.canPublish && !validated.canManage) {
      await prisma.accountPermission.deleteMany({
        where: { socialAccountId: accountId, userId: validated.userId },
      });

      await createActivityLog({
        workspaceId: id,
        userId: session.user.id,
        type: 'PERMISSIONS_UPDATED',
        action: `Revoked access to ${account.platform} account (${account.accountName})`,
        resourceType: 'accountPermission',
        resourceId: accountId,
        metadata: { userId: validated.userId, revoked: true },
      });

      await createNotification({
        workspaceId: id,
        userId: validated.userId,
        type: 'PERMISSIONS_CHANGED',
        title: 'Account Access Updated',
        message: `Your access to ${account.accountName} (${account.platform}) was revoked`,
        data: { socialAccountId: accountId },
      });

      return NextResponse.json({ revoked: true });
    }

    const permission = await prisma.accountPermission.upsert({
      where: {
        socialAccountId_userId: { socialAccountId: accountId, userId: validated.userId },
      },
      update: {
        canRead: validated.canRead,
        canWrite: validated.canWrite,
        canPublish: validated.canPublish,
        canManage: validated.canManage,
      },
      create: {
        socialAccountId: accountId,
        userId: validated.userId,
        canRead: validated.canRead,
        canWrite: validated.canWrite,
        canPublish: validated.canPublish,
        canManage: validated.canManage,
      },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'PERMISSIONS_UPDATED',
      action: `Updated permissions for ${account.platform} account (${account.accountName})`,
      resourceType: 'accountPermission',
      resourceId: permission.id,
      metadata: validated,
    });

    if (validated.userId !== session.user.id) {
      await createNotification({
        workspaceId: id,
        userId: validated.userId,
        type: 'PERMISSIONS_CHANGED',
        title: 'Account Permissions Updated',
        message: `Your permissions for ${account.accountName} (${account.platform}) were updated`,
        data: { socialAccountId: accountId },
      });
    }

    return NextResponse.json(permission);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error assigning permission:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
