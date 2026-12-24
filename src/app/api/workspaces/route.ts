import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createActivityLog } from '@/lib/auth-utils';
import {
  DEFAULT_ROLE_PERMISSIONS,
  ensurePermissionCatalog,
  getEffectivePermissions,
} from '@/lib/rbac';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { z } from 'zod';

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().min(3).max(50).regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens'),
  description: z.string().max(500).optional(),
});

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const memberships = await prisma.workspaceMember.findMany({
      where: { userId: session.user.id },
      include: {
        workspace: {
          include: {
            owner: {
              select: { id: true, name: true, email: true, image: true },
            },
            _count: {
              select: { members: true, posts: true, socialAccounts: true },
            },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    });

    const workspaces = await Promise.all(
      memberships.map(async (m) => ({
        ...m.workspace,
        userRole: m.role,
        userPermissions: await getEffectivePermissions(m.workspaceId, m),
      }))
    );

    return NextResponse.json(workspaces);
  } catch (error) {
    console.error('Error fetching workspaces:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = checkRateLimit(getClientKey(request, `create-ws:${session.user.id}`), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 20,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const validated = createWorkspaceSchema.parse(body);

    const existingSlug = await prisma.workspace.findUnique({
      where: { slug: validated.slug },
    });

    if (existingSlug) {
      return NextResponse.json({ error: 'Workspace slug already taken' }, { status: 400 });
    }

    await ensurePermissionCatalog();

    const workspace = await prisma.workspace.create({
      data: {
        name: validated.name,
        slug: validated.slug,
        description: validated.description,
        ownerId: session.user.id,
        members: {
          create: {
            userId: session.user.id,
            role: 'ADMIN',
            permissions: '{}',
          },
        },
        roles: {
          create: [
            {
              name: 'ADMIN',
              description: 'Full workspace access',
              permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS.ADMIN),
              isSystem: true,
            },
            {
              name: 'MARKETING_MANAGER',
              description: 'Manage marketing campaigns and content',
              permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS.MARKETING_MANAGER),
              isSystem: true,
            },
            {
              name: 'CONTENT_CREATOR',
              description: 'Create and edit content',
              permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS.CONTENT_CREATOR),
              isSystem: true,
            },
            {
              name: 'REVIEWER',
              description: 'Review and approve content',
              permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS.REVIEWER),
              isSystem: true,
            },
          ],
        },
      },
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
        },
      },
    });

    await createActivityLog({
      workspaceId: workspace.id,
      userId: session.user.id,
      type: 'WORKSPACE_CREATED',
      action: 'Created workspace',
      resourceType: 'workspace',
      resourceId: workspace.id,
    });

    return NextResponse.json(workspace, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Validation failed', issues: error.issues }, { status: 400 });
    }
    console.error('Error creating workspace:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
