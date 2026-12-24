import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getAppBaseUrl } from '@/lib/email';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { hasWorkspacePermission, safeParseJson } from '@/lib/rbac';
import {
  createAndSendWorkspaceInvitation,
  invitationPayloadSchema,
  sanitizeInvitationForClient,
} from '@/lib/invitations';
import { z } from 'zod';

export async function GET(
  _request: NextRequest,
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
      return NextResponse.json({ error: 'Insufficient permissions to view invitations' }, { status: 403 });
    }

    await prisma.workspaceInvitation.updateMany({
      where: {
        workspaceId: id,
        status: 'PENDING',
        expiresAt: { lt: new Date() },
      },
      data: { status: 'EXPIRED' },
    });

    const invitations = await prisma.workspaceInvitation.findMany({
      where: { workspaceId: id },
      include: {
        sender: { select: { id: true, name: true, email: true, image: true } },
        recipient: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const baseUrl = getAppBaseUrl();

    return NextResponse.json(
      invitations.map((inv) => ({
        ...sanitizeInvitationForClient(inv),
        permissions: safeParseJson<Record<string, boolean>>(inv.permissions, {}),
        invitationUrl: `${baseUrl}/invite/${inv.token}`,
      }))
    );
  } catch (error) {
    console.error('Error fetching invitations:', error);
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

    const rl = checkRateLimit(getClientKey(request, `invite:${session.user.id}`), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 50,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many invitations sent. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const { id } = await params;

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'manageMembers');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Only admins can send invitations' }, { status: 403 });
    }

    const body = await request.json();
    const validated = invitationPayloadSchema.parse(body);

    const result = await createAndSendWorkspaceInvitation({
      workspaceId: id,
      senderId: session.user.id,
      inviterName: session.user.name || session.user.email,
      email: validated.email,
      recipientName: validated.recipientName,
      role: validated.role,
      personalMessage: validated.message,
      permissions: validated.permissions,
      strictEmailDelivery: false,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.invitation, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid input', issues: error.issues },
        { status: 400 }
      );
    }
    console.error('Error creating invitation:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
