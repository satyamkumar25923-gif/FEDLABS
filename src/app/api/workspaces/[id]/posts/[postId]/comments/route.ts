import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog, createNotification } from '@/lib/auth-utils';
import { getEffectivePermissions } from '@/lib/rbac';
import { z } from 'zod';

const createCommentSchema = z.object({
  content: z.string().min(1).max(5000),
});

const querySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(50),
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

    const post = await prisma.contentPost.findUnique({ where: { id: postId } });
    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    const [comments, total] = await Promise.all([
      prisma.postComment.findMany({
        where: { postId },
        include: {
          user: { select: { id: true, name: true, email: true, image: true } },
        },
        orderBy: { createdAt: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.postComment.count({ where: { postId } }),
    ]);

    return NextResponse.json({
      comments,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error fetching comments:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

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

    const post = await prisma.contentPost.findUnique({
      where: { id: postId },
      include: { creator: { select: { id: true, name: true, email: true } } },
    });

    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const effectivePerms = await getEffectivePermissions(id, member);
    if (!effectivePerms.addFeedback && member.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Insufficient permissions to add comments' }, { status: 403 });
    }

    const body = await request.json();
    const validated = createCommentSchema.parse(body);

    const comment = await prisma.postComment.create({
      data: {
        postId,
        userId: session.user.id,
        content: validated.content,
      },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'COMMENT_ADDED',
      action: 'Added comment to post',
      resourceType: 'post',
      resourceId: postId,
      metadata: { commentId: comment.id },
    });

    if (post.creatorId !== session.user.id) {
      await createNotification({
        workspaceId: id,
        userId: post.creatorId,
        type: 'COMMENT_ADDED',
        title: 'New Comment on Your Post',
        message: `${session.user.name || session.user.email} commented on your post`,
        data: { postId, commentId: comment.id },
      });
    }

    return NextResponse.json(comment, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid input', issues: error.issues }, { status: 400 });
    }
    console.error('Error creating comment:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}