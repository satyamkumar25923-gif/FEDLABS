import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog } from '@/lib/auth-utils';
import { encryptToken, sanitizeSocialAccount } from '@/lib/crypto';
import { getEffectivePermissions, hasWorkspacePermission } from '@/lib/rbac';
import { z } from 'zod';

const connectAccountSchema = z.object({
  platform: z.enum(['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X']),
  platformAccountId: z.string().trim().min(1),
  accountName: z.string().trim().min(1),
  accountUsername: z.string().trim().optional(),
  accessToken: z.string().trim().min(1),
  refreshToken: z.string().trim().optional(),
  tokenExpiresAt: z.string().datetime().optional(),
  scope: z.string().optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const member = await getWorkspaceMember(id, session.user.id);
    if (!member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }

    const effectivePerms = await getEffectivePermissions(id, member);
    const isAdminOrManager = member.role === 'ADMIN' || Boolean(effectivePerms.manageSocialAccounts);

    const accounts = await prisma.socialAccount.findMany({
      where: { workspaceId: id },
      include: {
        owner: {
          select: { id: true, name: true, email: true, image: true },
        },
        permissions: {
          include: {
            user: {
              select: { id: true, name: true, email: true, image: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const visibleAccounts = accounts
      .filter((account) => {
        if (isAdminOrManager) return true;
        if (account.ownerId === session.user.id) return true;
        return account.permissions.some((p) => p.userId === session.user.id && p.canRead);
      })
      .map((account) => {
        const myPerm = account.permissions.find((p) => p.userId === session.user.id);
        const isOwner = account.ownerId === session.user.id;
        return {
          ...sanitizeSocialAccount(account),
          userCanRead: isAdminOrManager || isOwner || Boolean(myPerm?.canRead),
          userCanWrite: isAdminOrManager || isOwner || Boolean(myPerm?.canWrite),
          userCanPublish: isAdminOrManager || isOwner || Boolean(myPerm?.canPublish),
          userCanManage: isAdminOrManager || isOwner || Boolean(myPerm?.canManage),
          isOwner,
        };
      });

    return NextResponse.json(visibleAccounts);
  } catch (error) {
    console.error('Error fetching social accounts:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageSocialAccounts');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to connect accounts' }, { status: 403 });
    }

    const body = await request.json();
    const validated = connectAccountSchema.parse(body);

    const existing = await prisma.socialAccount.findUnique({
      where: {
        workspaceId_platform_platformAccountId: {
          workspaceId: id,
          platform: validated.platform,
          platformAccountId: validated.platformAccountId,
        },
      },
    });

    if (existing) {
      return NextResponse.json({ error: 'This account is already connected to the workspace' }, { status: 400 });
    }

    const account = await prisma.socialAccount.create({
      data: {
        workspaceId: id,
        platform: validated.platform,
        platformAccountId: validated.platformAccountId,
        accountName: validated.accountName,
        accountUsername: validated.accountUsername,
        accessToken: encryptToken(validated.accessToken),
        refreshToken: validated.refreshToken ? encryptToken(validated.refreshToken) : null,
        tokenExpiresAt: validated.tokenExpiresAt ? new Date(validated.tokenExpiresAt) : null,
        scope: validated.scope,
        status: 'CONNECTED',
        ownerId: session.user.id,
      },
      include: {
        owner: {
          select: { id: true, name: true, email: true, image: true },
        },
      },
    });

    await prisma.accountPermission.create({
      data: {
        socialAccountId: account.id,
        userId: session.user.id,
        canRead: true,
        canWrite: true,
        canPublish: true,
        canManage: true,
      },
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'SOCIAL_ACCOUNT_CONNECTED',
      action: `Connected ${validated.platform} account: ${validated.accountName}`,
      resourceType: 'socialAccount',
      resourceId: account.id,
      metadata: { platform: validated.platform, accountName: validated.accountName },
    });

    return NextResponse.json(sanitizeSocialAccount(account), { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Validation error', issues: error.issues }, { status: 400 });
    }
    console.error('Error connecting social account:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
