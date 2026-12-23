import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createActivityLog } from '@/lib/auth-utils';
import {
  ensureWorkspaceRoles,
  hasWorkspacePermission,
  PERMISSION_CATALOG,
  safeParseJson,
} from '@/lib/rbac';
import { z } from 'zod';

const updateRoleSchema = z.object({
  roleId: z.string().optional(),
  name: z.string().min(1),
  description: z.string().max(300).optional(),
  permissions: z.record(z.string(), z.boolean()),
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
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: id, userId: session.user.id } },
    });
    if (!member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }

    await ensureWorkspaceRoles(id);

    const [roles, catalog] = await Promise.all([
      prisma.role.findMany({
        where: { workspaceId: id },
        orderBy: { isSystem: 'desc' },
      }),
      prisma.permission.findMany({
        orderBy: { category: 'asc' },
      }),
    ]);

    return NextResponse.json({
      roles: roles.map((r) => ({
        ...r,
        permissions: safeParseJson<Record<string, boolean>>(r.permissions, {}),
      })),
      permissionsCatalog: catalog.length > 0 ? catalog : PERMISSION_CATALOG,
    });
  } catch (error) {
    console.error('Error fetching roles:', error);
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
    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageRoles');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to manage roles' }, { status: 403 });
    }

    await ensureWorkspaceRoles(id);

    const body = await request.json();
    const validated = updateRoleSchema.parse(body);

    const validKeys = new Set<string>(PERMISSION_CATALOG.map((p) => p.key));
    const sanitizedPermissions: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(validated.permissions)) {
      if (validKeys.has(k)) {
        sanitizedPermissions[k] = v;
      }
    }

    // Prevent locking out ADMIN from managing members/roles
    if (validated.name === 'ADMIN') {
      sanitizedPermissions.manageMembers = true;
      sanitizedPermissions.manageRoles = true;
    }

    const existing = await prisma.role.findUnique({
      where: { workspaceId_name: { workspaceId: id, name: validated.name } },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Role not found' }, { status: 404 });
    }

    const updated = await prisma.role.update({
      where: { id: existing.id },
      data: {
        description: validated.description ?? existing.description,
        permissions: JSON.stringify(sanitizedPermissions),
      },
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'PERMISSIONS_UPDATED',
      action: `Updated permissions for role ${validated.name}`,
      resourceType: 'role',
      resourceId: updated.id,
      metadata: { role: validated.name, permissions: sanitizedPermissions },
    });

    return NextResponse.json({
      ...updated,
      permissions: sanitizedPermissions,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error updating role:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
