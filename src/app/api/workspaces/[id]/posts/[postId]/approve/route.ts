import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog, createNotification } from '@/lib/auth-utils';
import { getEffectivePermissions } from '@/lib/rbac';
import { z } from 'zod';

const approveSchema = z.object({
  action: z.enum(['approve', 'reject']),
  comment: z.string().max(2000).optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; postId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, postId } = await params;

    const member = await getWorkspaceMember(id, session.user.id);
    if (!member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }

    const effectivePerms = await getEffectivePermissions(id, member);

    const post = await prisma.contentPost.findUnique({
      where: { id: postId },
      include: {
        creator: { select: { id: true, name: true, email: true } },
      },
    });

    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    if (post.status !== 'PENDING_APPROVAL') {
      return NextResponse.json({ error: 'Post is not pending approval' }, { status: 400 });
    }

    const body = await request.json();
    const validated = approveSchema.parse(body);

    const hasPerm =
      validated.action === 'approve'
        ? Boolean(effectivePerms.approvePosts) || post.reviewerId === session.user.id
        : Boolean(effectivePerms.rejectPosts) || post.reviewerId === session.user.id;

    if (!hasPerm) {
      return NextResponse.json({ error: 'Insufficient permissions to review this post' }, { status: 403 });
    }

    if (validated.action === 'reject' && !validated.comment?.trim()) {
      return NextResponse.json({ error: 'A rejection reason is required' }, { status: 400 });
    }

    const approval = await prisma.$transaction(async (tx) => {
      const created = await tx.postApproval.create({
        data: {
          postId,
          reviewerId: session.user.id,
          action: validated.action,
          comment: validated.comment?.trim() || null,
        },
        include: {
          reviewer: { select: { id: true, name: true, email: true, image: true } },
        },
      });

      if (validated.action === 'approve') {
        await tx.contentPost.update({
          where: { id: postId },
          data: {
            status: 'APPROVED',
            reviewerId: session.user.id,
            rejectedAt: null,
            rejectionReason: null,
          },
        });
      } else {
        await tx.contentPost.update({
          where: { id: postId },
          data: {
            status: 'REJECTED',
            reviewerId: session.user.id,
            rejectedAt: new Date(),
            rejectionReason: validated.comment?.trim(),
          },
        });
      }

      return created;
    });

    if (validated.action === 'approve') {
      await createActivityLog({
        workspaceId: id,
        userId: session.user.id,
        type: 'POST_APPROVED',
        action: 'Approved post',
        resourceType: 'post',
        resourceId: postId,
        metadata: { comment: validated.comment },
      });

      await createNotification({
        workspaceId: id,
        userId: post.creatorId,
        type: 'POST_APPROVED',
        title: 'Post Approved',
        message: `Your post was approved by ${session.user.name || session.user.email}`,
        data: { postId, approvalId: approval.id },
      });
    } else {
      await createActivityLog({
        workspaceId: id,
        userId: session.user.id,
        type: 'POST_REJECTED',
        action: 'Rejected post',
        resourceType: 'post',
        resourceId: postId,
        metadata: { reason: validated.comment },
      });

      await createNotification({
        workspaceId: id,
        userId: post.creatorId,
        type: 'POST_REJECTED',
        title: 'Post Rejected',
        message: `Your post was rejected by ${session.user.name || session.user.email}: ${validated.comment}`,
        data: { postId, approvalId: approval.id, reason: validated.comment },
      });
    }

    return NextResponse.json(approval, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid input', issues: error.issues }, { status: 400 });
    }
    console.error('Error processing approval:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
