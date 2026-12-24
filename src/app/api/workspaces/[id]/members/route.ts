import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog, createNotification } from '@/lib/auth-utils';
import {
  getEffectivePermissions,
  hasWorkspacePermission,
  PERMISSION_CATALOG,
  safeParseJson,
} from '@/lib/rbac';
import { issueAuthToken } from '@/lib/tokens';
import { sendPasswordResetEmail } from '@/lib/email';
import { formatZodError } from '@/lib/calendar-events';
import { z } from 'zod';

const ROLE_ENUM = z.enum(['ADMIN', 'MARKETING_MANAGER', 'CONTENT_CREATOR', 'REVIEWER']);
const AVAILABILITY_VALUES = ['AVAILABLE', 'BUSY', 'AWAY', 'ON_LEAVE'] as const;
const AVAILABILITY_ENUM = z.enum(AVAILABILITY_VALUES);

const updateMemberSchema = z.object({
  userId: z.string().min(1),
  role: ROLE_ENUM.optional(),
  permissions: z.record(z.string(), z.boolean()).optional(),
  name: z.string().trim().min(1, 'Name cannot be empty').max(100).optional(),
  department: z.string().trim().max(100).nullable().optional(),
  availability: AVAILABILITY_ENUM.optional(),
});

const addMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email('A valid email address is required').max(254),
  name: z.string().trim().min(1).max(100).optional(),
  role: ROLE_ENUM.default('CONTENT_CREATOR'),
  department: z.string().trim().max(100).nullable().optional(),
  availability: AVAILABILITY_ENUM.default('AVAILABLE'),
});

const ACCOUNT_SETUP_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Directly adds a team member to the workspace (requires `manageMembers`).
 * - If a user with that email already exists they are added immediately.
 * - Otherwise a passwordless account is created and a secure, time-limited
 *   "set your password" link is emailed to them (reuses the password-reset flow).
 */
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

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageMembers');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to add members' }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const validated = addMemberSchema.parse(body);

    let user = await prisma.user.findUnique({ where: { email: validated.email } });
    let accountCreated = false;

    if (user) {
      const existingMember = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: id, userId: user.id } },
      });
      if (existingMember) {
        return NextResponse.json({ error: 'This user is already a member of the workspace' }, { status: 409 });
      }
    }

    const member = await prisma.$transaction(async (tx) => {
      if (!user) {
        user = await tx.user.create({
          data: { email: validated.email, name: validated.name || null },
        });
        accountCreated = true;
      }
      const created = await tx.workspaceMember.create({
        data: {
          workspaceId: id,
          userId: user.id,
          role: validated.role,
          department: validated.department || null,
          availability: validated.availability,
        },
        include: {
          user: { select: { id: true, name: true, email: true, image: true } },
        },
      });
      // Any pending invitation for this email is now fulfilled.
      await tx.workspaceInvitation.updateMany({
        where: { workspaceId: id, email: validated.email, status: 'PENDING' },
        data: { status: 'ACCEPTED', acceptedAt: new Date() },
      });
      return created;
    });

    let setupEmail: { sent: boolean; reason?: string } | null = null;
    if (accountCreated) {
      try {
        const { rawToken } = await issueAuthToken('reset', validated.email, ACCOUNT_SETUP_TTL_MS);
        const result = await sendPasswordResetEmail({
          to: validated.email,
          name: validated.name,
          token: rawToken,
          expiresInMinutes: ACCOUNT_SETUP_TTL_MS / 60000,
        });
        setupEmail = { sent: result.sent, reason: result.reason };
      } catch (err) {
        console.error('[Members] Failed to send account setup email:', err);
        setupEmail = { sent: false, reason: 'Failed to send account setup email' };
      }
    }

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'MEMBER_ADDED',
      action: `Added ${member.user.name || member.user.email} as ${validated.role.replace(/_/g, ' ')}`,
      resourceType: 'member',
      resourceId: member.userId,
      metadata: { role: validated.role, department: validated.department ?? null, accountCreated },
    });

    if (!accountCreated) {
      await createNotification({
        workspaceId: id,
        userId: member.userId,
        type: 'MEMBER_JOINED',
        title: 'You were added to a workspace',
        message: `You were added to ${permCheck.member.workspace.name} as ${validated.role.replace(/_/g, ' ')}`,
        data: { workspaceId: id },
      }).catch((err) => console.error('[Members] Failed to notify new member:', err));
    }

    return NextResponse.json(
      {
        ...member,
        permissions: safeParseJson<Record<string, boolean>>(member.permissions, {}),
        accountCreated,
        setupEmail,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(formatZodError(error), { status: 400 });
    }
    if ((error as { code?: string })?.code === 'P2002') {
      return NextResponse.json({ error: 'This user is already a member of the workspace' }, { status: 409 });
    }
    console.error('Error adding member:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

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

    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId: id },
      include: {
        user: {
          select: { id: true, name: true, email: true, image: true, createdAt: true },
        },
      },
      orderBy: { joinedAt: 'asc' },
    });

    const enriched = await Promise.all(
      members.map(async (m) => ({
        ...m,
        permissions: safeParseJson<Record<string, boolean>>(m.permissions, {}),
        effectivePermissions: await getEffectivePermissions(id, m),
      }))
    );

    return NextResponse.json(enriched);
  } catch (error) {
    console.error('Error fetching members:', error);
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

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageMembers');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const validated = updateMemberSchema.parse(body);

    const isSelf = validated.userId === session.user.id;
    const changesAccess = validated.role !== undefined || validated.permissions !== undefined;

    // Members may update their own profile details (name, department, availability),
    // but never their own role or permissions. Editing anyone else requires manageMembers.
    if (isSelf && changesAccess) {
      return NextResponse.json({ error: 'Cannot modify your own role or permissions' }, { status: 400 });
    }
    if (!isSelf && !permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to update members' }, { status: 403 });
    }

    const targetMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: id, userId: validated.userId } },
      include: { workspace: { select: { name: true, ownerId: true } } },
    });

    if (!targetMember) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    if (targetMember.workspace.ownerId === validated.userId && validated.role && validated.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Cannot downgrade workspace owner role' }, { status: 400 });
    }

    let sanitizedPerms: string | undefined;
    if (validated.permissions !== undefined) {
      const roleCheck = await hasWorkspacePermission(id, session.user.id, 'manageRoles');
      if (!roleCheck.allowed) {
        return NextResponse.json({ error: 'Insufficient permissions to customize member permissions' }, { status: 403 });
      }
      const validKeys = new Set<string>(PERMISSION_CATALOG.map((p) => p.key));
      const filtered: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(validated.permissions)) {
        if (validKeys.has(k)) filtered[k] = v;
      }
      sanitizedPerms = JSON.stringify(filtered);
    }

    const updatedMember = await prisma.$transaction(async (tx) => {
      if (validated.name !== undefined) {
        await tx.user.update({
          where: { id: validated.userId },
          data: { name: validated.name },
        });
      }
      return tx.workspaceMember.update({
        where: { workspaceId_userId: { workspaceId: id, userId: validated.userId } },
        data: {
          role: validated.role,
          permissions: sanitizedPerms,
          department: validated.department === undefined ? undefined : validated.department || null,
          availability: validated.availability,
        },
        include: {
          user: {
            select: { id: true, name: true, email: true, image: true },
          },
        },
      });
    });

    const profileChanged =
      validated.name !== undefined || validated.department !== undefined || validated.availability !== undefined;
    if (profileChanged) {
      await createActivityLog({
        workspaceId: id,
        userId: session.user.id,
        type: 'MEMBER_UPDATED',
        action: `Updated details for ${updatedMember.user.name || updatedMember.user.email}`,
        resourceType: 'member',
        resourceId: validated.userId,
        metadata: {
          name: validated.name,
          department: validated.department,
          availability: validated.availability,
        },
      });
    }

    if (validated.role && validated.role !== targetMember.role) {
      await createActivityLog({
        workspaceId: id,
        userId: session.user.id,
        type: 'ROLE_CHANGED',
        action: `Changed ${updatedMember.user.name || updatedMember.user.email}'s role to ${validated.role}`,
        resourceType: 'member',
        resourceId: validated.userId,
        metadata: { previousRole: targetMember.role, newRole: validated.role },
      });
    }

    if (sanitizedPerms !== undefined) {
      await createActivityLog({
        workspaceId: id,
        userId: session.user.id,
        type: 'PERMISSIONS_UPDATED',
        action: `Updated custom permissions for ${updatedMember.user.name || updatedMember.user.email}`,
        resourceType: 'member',
        resourceId: validated.userId,
        metadata: { permissions: validated.permissions },
      });
    }

    if (changesAccess) {
      await createNotification({
        workspaceId: id,
        userId: validated.userId,
        type: 'PERMISSIONS_CHANGED',
        title: 'Role & Permissions Updated',
        message: `Your role/permissions in ${targetMember.workspace.name} were updated (${updatedMember.role.replace(/_/g, ' ')})`,
        data: { memberId: validated.userId, newRole: updatedMember.role },
      });
    }

    return NextResponse.json({
      ...updatedMember,
      permissions: safeParseJson<Record<string, boolean>>(updatedMember.permissions, {}),
      effectivePermissions: await getEffectivePermissions(id, updatedMember),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(formatZodError(error), { status: 400 });
    }
    console.error('Error updating member:', error);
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
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageMembers');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to remove members' }, { status: 403 });
    }

    if (userId === session.user.id) {
      return NextResponse.json({ error: 'Cannot remove yourself' }, { status: 400 });
    }

    const targetMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: id, userId } },
      include: { user: true },
    });

    if (!targetMember) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    if (targetMember.user.id === permCheck.member.workspace?.ownerId) {
      return NextResponse.json({ error: 'Cannot remove workspace owner' }, { status: 400 });
    }

    // Remove the member and their attendee assignments on this workspace's events in a
    // single transaction. The events themselves are preserved (including events the
    // removed member created) so the shared calendar is never silently corrupted.
    const [removedAssignments] = await prisma.$transaction([
      prisma.eventAttendee.deleteMany({
        where: {
          userId,
          event: { workspaceId: id },
        },
      }),
      prisma.workspaceMember.delete({
        where: { workspaceId_userId: { workspaceId: id, userId } },
      }),
    ]);

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'MEMBER_REMOVED',
      action: `Removed member ${targetMember.user.name || targetMember.user.email}`,
      resourceType: 'member',
      resourceId: userId,
      metadata: { removedEventAssignments: removedAssignments.count },
    });

    return NextResponse.json({ success: true, removedEventAssignments: removedAssignments.count });
  } catch (error) {
    console.error('Error removing member:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
