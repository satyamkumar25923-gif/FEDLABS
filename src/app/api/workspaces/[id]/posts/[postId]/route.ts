import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog, createNotification } from '@/lib/auth-utils';
import {
  canAccessSocialAccount,
  getEffectivePermissions,
  safeParseJson,
} from '@/lib/rbac';
import { z } from 'zod';

const updatePostSchema = z.object({
  caption: z.string().max(10000).optional(),
  mediaUrls: z.array(z.string().min(1)).optional(),
  platforms: z.array(z.enum(['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X'])).optional(),
  selectedAccounts: z.array(z.string()).optional(),
  status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'CANCELLED']).optional(),
  reviewerId: z.string().nullable().optional(),
});

export async function GET(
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
        creator: { select: { id: true, name: true, email: true, image: true } },
        reviewer: { select: { id: true, name: true, email: true, image: true } },
        media: true,
        approvals: {
          include: { reviewer: { select: { id: true, name: true, email: true, image: true } } },
          orderBy: { createdAt: 'desc' },
        },
        comments: {
          include: { user: { select: { id: true, name: true, email: true, image: true } } },
          orderBy: { createdAt: 'asc' },
        },
        scheduledJobs: {
          include: {
            socialAccount: {
              select: { id: true, platform: true, accountName: true, accountUsername: true },
            },
          },
        },
        publishedPosts: {
          include: {
            socialAccount: {
              select: { id: true, platform: true, accountName: true, accountUsername: true },
            },
          },
        },
      },
    });

    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const isCreator = post.creatorId === session.user.id;
    const canEdit = Boolean(effectivePerms.manageContent) || (isCreator && Boolean(effectivePerms.editAssignedContent));
    const canDelete = Boolean(effectivePerms.manageContent) || isCreator;
    const canApprove = Boolean(effectivePerms.approvePosts) || post.reviewerId === session.user.id;
    const canSchedule = post.status === 'APPROVED' && Boolean(effectivePerms.schedulePosts);
    const canPublish = post.status === 'APPROVED' && Boolean(effectivePerms.publishPosts);

    return NextResponse.json({
      ...post,
      mediaUrls: safeParseJson<string[]>(post.mediaUrls, []),
      platforms: safeParseJson<string[]>(post.platforms, []),
      selectedAccounts: safeParseJson<string[]>(post.selectedAccounts, []),
      permissions: { canEdit, canDelete, canApprove, canSchedule, canPublish },
    });
  } catch (error) {
    console.error('Error fetching post:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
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
    });

    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const isCreator = post.creatorId === session.user.id;
    const canEdit = Boolean(effectivePerms.manageContent) || (isCreator && Boolean(effectivePerms.editAssignedContent));
    if (!canEdit) {
      return NextResponse.json({ error: 'Insufficient permissions to edit this post' }, { status: 403 });
    }

    if (['PUBLISHED', 'PUBLISHING', 'SCHEDULED'].includes(post.status)) {
      return NextResponse.json({ error: 'Cannot edit published or scheduled posts directly' }, { status: 400 });
    }

    const body = await request.json();
    const validated = updatePostSchema.parse(body);

    if (validated.status === 'PENDING_APPROVAL' && !effectivePerms.submitForApproval) {
      return NextResponse.json({ error: 'Insufficient permissions to submit for approval' }, { status: 403 });
    }

    if (validated.selectedAccounts) {
      for (const accountId of validated.selectedAccounts) {
        const accountCheck = await canAccessSocialAccount(
          id,
          session.user.id,
          member,
          accountId,
          'canWrite'
        );
        if (!accountCheck.account) {
          return NextResponse.json({ error: `Account ${accountId} does not belong to this workspace` }, { status: 400 });
        }
        if (!accountCheck.allowed) {
          return NextResponse.json({ error: `No write permission for account ${accountCheck.account.accountName}` }, { status: 403 });
        }
      }
    }

    const updatedPost = await prisma.contentPost.update({
      where: { id: postId },
      data: {
        caption: validated.caption,
        mediaUrls: validated.mediaUrls ? JSON.stringify(validated.mediaUrls) : undefined,
        platforms: validated.platforms ? JSON.stringify(validated.platforms) : undefined,
        selectedAccounts: validated.selectedAccounts ? JSON.stringify(validated.selectedAccounts) : undefined,
        status: validated.status,
        reviewerId: validated.reviewerId,
      },
      include: {
        creator: { select: { id: true, name: true, email: true, image: true } },
        reviewer: { select: { id: true, name: true, email: true, image: true } },
      },
    });

    if (validated.status === 'PENDING_APPROVAL' && post.status !== 'PENDING_APPROVAL') {
      const targetReviewer = validated.reviewerId ?? updatedPost.reviewerId;
      if (targetReviewer) {
        await createNotification({
          workspaceId: id,
          userId: targetReviewer,
          type: 'POST_SUBMITTED_FOR_REVIEW',
          title: 'Post Submitted for Review',
          message: `${session.user.name || session.user.email} submitted a post for your review`,
          data: { postId: post.id },
        });
      } else {
        const reviewers = await prisma.workspaceMember.findMany({
          where: {
            workspaceId: id,
            role: { in: ['ADMIN', 'REVIEWER'] },
            userId: { not: session.user.id },
          },
          select: { userId: true },
        });
        await Promise.all(
          reviewers.map((r) =>
            createNotification({
              workspaceId: id,
              userId: r.userId,
              type: 'POST_SUBMITTED_FOR_REVIEW',
              title: 'Post Submitted for Review',
              message: `${session.user.name || session.user.email} submitted a post for review`,
              data: { postId: post.id },
            })
          )
        );
      }
    }

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'POST_EDITED',
      action: validated.status === 'PENDING_APPROVAL' ? 'Submitted post for approval' : 'Updated post',
      resourceType: 'post',
      resourceId: postId,
      metadata: validated,
    });

    return NextResponse.json({
      ...updatedPost,
      mediaUrls: safeParseJson<string[]>(updatedPost.mediaUrls, []),
      platforms: safeParseJson<string[]>(updatedPost.platforms, []),
      selectedAccounts: safeParseJson<string[]>(updatedPost.selectedAccounts, []),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid input', issues: error.issues }, { status: 400 });
    }
    console.error('Error updating post:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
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
    });

    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const canDelete = post.creatorId === session.user.id || Boolean(effectivePerms.manageContent);
    if (!canDelete) {
      return NextResponse.json({ error: 'Insufficient permissions to delete this post' }, { status: 403 });
    }

    if (['PUBLISHED', 'PUBLISHING'].includes(post.status)) {
      return NextResponse.json({ error: 'Cannot delete published posts' }, { status: 400 });
    }

    await prisma.contentPost.delete({ where: { id: postId } });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'POST_EDITED',
      action: 'Deleted post',
      resourceType: 'post',
      resourceId: postId,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting post:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
