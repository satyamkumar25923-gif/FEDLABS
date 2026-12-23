import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog } from '@/lib/auth-utils';
import { sanitizeSocialAccount } from '@/lib/crypto';
import { getEffectivePermissions, hasWorkspacePermission } from '@/lib/rbac';
import { z } from 'zod';

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(500).optional().nullable(),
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

    const effectivePermissions = await getEffectivePermissions(id, member);

    const workspace = await prisma.workspace.findUnique({
      where: { id },
      include: {
        owner: {
          select: { id: true, name: true, email: true, image: true },
        },
        members: {
          include: {
            user: {
              select: { id: true, name: true, email: true, image: true },
            },
          },
          orderBy: { joinedAt: 'asc' },
        },
        socialAccounts: {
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
        },
        _count: {
          select: { posts: true, scheduledJobs: true, members: true },
        },
      },
    });

    if (!workspace) {
      return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });
    }

    const visibleAccounts = workspace.socialAccounts
      .filter((acc) => {
        if (member.role === 'ADMIN' || effectivePermissions.manageSocialAccounts) return true;
        if (acc.ownerId === session.user.id) return true;
        return acc.permissions.some((p) => p.userId === session.user.id && p.canRead);
      })
      .map((acc) => sanitizeSocialAccount(acc));

    return NextResponse.json({
      ...workspace,
      socialAccounts: visibleAccounts,
      userRole: member.role,
      userPermissions: effectivePermissions,
    });
  } catch (error) {
    console.error('Error fetching workspace:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageSettings');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to update workspace' }, { status: 403 });
    }

    const body = await request.json();
    const validated = updateWorkspaceSchema.parse(body);

    const workspace = await prisma.workspace.update({
      where: { id },
      data: {
        name: validated.name,
        description: validated.description,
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
      type: 'WORKSPACE_UPDATED',
      action: 'Updated workspace settings',
      resourceType: 'workspace',
      resourceId: id,
      metadata: validated,
    });

    return NextResponse.json(workspace);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error updating workspace:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const workspace = await prisma.workspace.findUnique({
      where: { id },
      select: { ownerId: true },
    });

    if (!workspace) {
      return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });
    }

    if (workspace.ownerId !== session.user.id) {
      return NextResponse.json({ error: 'Only workspace owner can delete' }, { status: 403 });
    }

    await prisma.workspace.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting workspace:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
