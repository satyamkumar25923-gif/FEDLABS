import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog, createNotification } from '@/lib/auth-utils';
import { MAX_FILES_PER_POST, SavedMediaFile, validateAndSaveMediaFile } from '@/lib/media';
import {
  canAccessSocialAccount,
  getEffectivePermissions,
  hasWorkspacePermission,
  safeParseJson,
} from '@/lib/rbac';
import { dateTimeString } from '@/lib/calendar-events';
import { z } from 'zod';

const createPostSchema = z.object({
  name: z.string().trim().max(255).optional().nullable(),
  caption: z.string().max(10000),
  mediaUrls: z.array(z.string().min(1)).optional(),
  platforms: z.array(z.enum(['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X'])),
  selectedAccounts: z.array(z.string()),
  status: z.enum(['DRAFT', 'PENDING_APPROVAL']).default('DRAFT'),
  scheduledAt: dateTimeString.optional().nullable(),
  reviewerId: z.string().optional().nullable(),
});

const querySchema = z.object({
  status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'REJECTED', 'CANCELLED']).optional(),
  creatorId: z.string().optional(),
  platform: z.enum(['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X']).optional(),
  q: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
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
    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    const where: Record<string, unknown> = { workspaceId: id };
    if (query.status) where.status = query.status;
    if (query.creatorId) where.creatorId = query.creatorId;
    if (query.q && query.q.trim()) {
      where.caption = { contains: query.q.trim() };
    }

    const allMatching = await prisma.contentPost.findMany({
      where,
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
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        scheduledJobs: true,
        publishedPosts: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const platformFiltered = query.platform
      ? allMatching.filter((post) => {
          const platforms = safeParseJson<string[]>(post.platforms, []);
          return platforms.includes(query.platform!);
        })
      : allMatching;

    const total = platformFiltered.length;
    const paged = platformFiltered.slice((query.page - 1) * query.limit, query.page * query.limit);

    const postsWithAccess = paged.map((post) => {
      const isCreator = post.creatorId === session.user.id;
      const canEdit = Boolean(effectivePerms.manageContent) || (isCreator && Boolean(effectivePerms.editAssignedContent));
      const canDelete = Boolean(effectivePerms.manageContent) || isCreator;
      const canApprove = Boolean(effectivePerms.approvePosts) || post.reviewerId === session.user.id;
      const canSchedule = post.status === 'APPROVED' && Boolean(effectivePerms.schedulePosts);
      const canPublish = post.status === 'APPROVED' && Boolean(effectivePerms.publishPosts);

      return {
        ...post,
        mediaUrls: safeParseJson<string[]>(post.mediaUrls, []),
        platforms: safeParseJson<string[]>(post.platforms, []),
        selectedAccounts: safeParseJson<string[]>(post.selectedAccounts, []),
        permissions: { canEdit, canDelete, canApprove, canSchedule, canPublish },
      };
    });

    return NextResponse.json({
      posts: postsWithAccess,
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
    console.error('Error fetching posts:', error);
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

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'createContent');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to create posts' }, { status: 403 });
    }

    const contentType = request.headers.get('content-type') || '';
    let rawBody: Record<string, unknown>;
    const uploadedFiles: SavedMediaFile[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const mediaFiles = formData.getAll('media').filter((f): f is File => f instanceof File && f.size > 0);
      if (mediaFiles.length > MAX_FILES_PER_POST) {
        return NextResponse.json({ error: `Maximum ${MAX_FILES_PER_POST} files allowed` }, { status: 400 });
      }
      if (mediaFiles.length > 0 && !permCheck.permissions?.uploadMedia) {
        return NextResponse.json({ error: 'Insufficient permissions to upload media' }, { status: 403 });
      }
      for (const file of mediaFiles) {
        uploadedFiles.push(await validateAndSaveMediaFile(file, id));
      }

      const existingMediaUrls = safeParseJson<string[]>(
        formData.get('mediaUrls')?.toString(),
        []
      );

      rawBody = {
        name: formData.get('name')?.toString() || undefined,
        caption: formData.get('caption')?.toString() || '',
        mediaUrls: [...existingMediaUrls, ...uploadedFiles.map((f) => f.url)],
        platforms: safeParseJson<string[]>(formData.get('platforms')?.toString(), []),
        selectedAccounts: safeParseJson<string[]>(formData.get('selectedAccounts')?.toString(), []),
        status: formData.get('status')?.toString() || 'DRAFT',
        reviewerId: formData.get('reviewerId')?.toString() || null,
        scheduledAt: formData.get('scheduledAt')?.toString() || undefined,
      };
    } else {
      rawBody = await request.json();
    }

    const validated = createPostSchema.parse(rawBody);

    if (validated.status === 'PENDING_APPROVAL' && !permCheck.permissions?.submitForApproval) {
      return NextResponse.json({ error: 'Insufficient permissions to submit posts for approval' }, { status: 403 });
    }

    if (validated.status === 'PENDING_APPROVAL' && !validated.caption.trim() && (validated.mediaUrls?.length || 0) === 0) {
      return NextResponse.json({ error: 'Post submitted for review must have caption or media' }, { status: 400 });
    }

    // Verify all selected accounts belong to workspace and user has write access
    for (const accountId of validated.selectedAccounts) {
      const accountCheck = await canAccessSocialAccount(
        id,
        session.user.id,
        permCheck.member,
        accountId,
        'canWrite'
      );
      if (!accountCheck.account) {
        return NextResponse.json({ error: `Social account ${accountId} does not belong to this workspace` }, { status: 400 });
      }
      if (!accountCheck.allowed) {
        return NextResponse.json({ error: `No write permission for account ${accountCheck.account.accountName}` }, { status: 403 });
      }
    }

    let validReviewerId: string | null = null;
    if (validated.reviewerId) {
      const reviewerMember = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: id, userId: validated.reviewerId } },
      });
      if (!reviewerMember) {
        return NextResponse.json({ error: 'Assigned reviewer is not a member of this workspace' }, { status: 400 });
      }
      validReviewerId = validated.reviewerId;
    }

    const mediaUrls = validated.mediaUrls || [];

    const post = await prisma.contentPost.create({
      data: {
        workspaceId: id,
        creatorId: session.user.id,
        reviewerId: validReviewerId,
        name: validated.name || null,
        caption: validated.caption,
        mediaUrls: JSON.stringify(mediaUrls),
        platforms: JSON.stringify(validated.platforms),
        selectedAccounts: JSON.stringify(validated.selectedAccounts),
        status: validated.status,
        scheduledAt: validated.scheduledAt ? new Date(validated.scheduledAt) : null,
        media: uploadedFiles.length > 0
          ? {
              create: uploadedFiles.map((f) => ({
                url: f.url,
                type: f.type,
                size: f.size,
                filename: f.filename,
                mimeType: f.mimeType,
              })),
            }
          : undefined,
      },
      include: {
        creator: { select: { id: true, name: true, email: true, image: true } },
        reviewer: { select: { id: true, name: true, email: true, image: true } },
        media: true,
      },
    });

    if (validated.status === 'PENDING_APPROVAL') {
      if (validReviewerId) {
        await createNotification({
          workspaceId: id,
          userId: validReviewerId,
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
      type: 'POST_CREATED',
      action: `Created post (${validated.status})`,
      resourceType: 'post',
      resourceId: post.id,
      metadata: { platforms: validated.platforms, status: validated.status },
    });

    return NextResponse.json(
      {
        ...post,
        mediaUrls,
        platforms: validated.platforms,
        selectedAccounts: validated.selectedAccounts,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid input', issues: error.issues }, { status: 400 });
    }
    console.error('Error creating post:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
