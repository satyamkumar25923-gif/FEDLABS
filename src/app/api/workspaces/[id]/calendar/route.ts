import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog, createNotification } from '@/lib/auth-utils';
import { canAccessSocialAccount, hasWorkspacePermission, safeParseJson } from '@/lib/rbac';
import { dateTimeString, formatZodError } from '@/lib/calendar-events';
import { format } from 'date-fns';
import { z } from 'zod';

const querySchema = z.object({
  view: z.enum(['month', 'week', 'day']).default('month'),
  date: dateTimeString.optional(),
  start: dateTimeString.optional(),
  end: dateTimeString.optional(),
  platform: z.enum(['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X']).optional(),
  memberId: z.string().min(1).optional(),
  accountId: z.string().min(1).optional(),
  status: z
    .enum([
      'DRAFT',
      'PENDING_APPROVAL',
      'APPROVED',
      'SCHEDULED',
      'PUBLISHING',
      'PUBLISHED',
      'FAILED',
      'REJECTED',
      'CANCELLED',
    ])
    .optional(),
});

const createTaskSchema = z.object({
  name: z.string().trim().max(255).optional().nullable(),
  caption: z.string().max(10000).default(''),
  scheduledAt: dateTimeString.nullable().optional(),
  platforms: z.array(z.enum(['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X'])).optional().default([]),
  selectedAccounts: z.array(z.string().min(1)).optional().default([]),
  assigneeId: z.string().min(1).nullable().optional(),
  status: z.enum(['DRAFT', 'PENDING_APPROVAL']).default('DRAFT'),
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

    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    let startDate: Date;
    let endDate: Date;

    if (query.start && query.end) {
      startDate = new Date(query.start);
      endDate = new Date(query.end);
      if (endDate < startDate) {
        return NextResponse.json({ error: 'end must be after start' }, { status: 400 });
      }
    } else {
      const referenceDate = query.date ? new Date(query.date) : new Date();
      if (query.view === 'month') {
        const firstOfMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
        startDate = new Date(firstOfMonth);
        startDate.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());
        startDate.setHours(0, 0, 0, 0);

        const lastOfMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0);
        endDate = new Date(lastOfMonth);
        endDate.setDate(lastOfMonth.getDate() + (6 - lastOfMonth.getDay()));
        endDate.setHours(23, 59, 59, 999);
      } else if (query.view === 'week') {
        const day = referenceDate.getDay();
        startDate = new Date(referenceDate);
        startDate.setDate(referenceDate.getDate() - day);
        startDate.setHours(0, 0, 0, 0);
        endDate = new Date(startDate);
        endDate.setDate(startDate.getDate() + 6);
        endDate.setHours(23, 59, 59, 999);
      } else {
        startDate = new Date(referenceDate);
        startDate.setHours(0, 0, 0, 0);
        endDate = new Date(referenceDate);
        endDate.setHours(23, 59, 59, 999);
      }
    }

    const andConditions: Array<Record<string, unknown>> = [
      {
        OR: [
          { scheduledAt: { gte: startDate, lte: endDate } },
          { publishedAt: { gte: startDate, lte: endDate } },
          {
            scheduledAt: null,
            publishedAt: null,
            createdAt: { gte: startDate, lte: endDate },
          },
        ],
      },
    ];

    if (query.status) {
      andConditions.push({ status: query.status });
    }
    if (query.memberId) {
      andConditions.push({
        OR: [{ creatorId: query.memberId }, { reviewerId: query.memberId }],
      });
    }

    const posts = await prisma.contentPost.findMany({
      where: {
        workspaceId: id,
        AND: andConditions,
      },
      include: {
        creator: { select: { id: true, name: true, email: true, image: true } },
        reviewer: { select: { id: true, name: true, email: true, image: true } },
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
      orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }],
    });

    const filteredPosts = posts
      .map((post) => {
        const platforms = safeParseJson<string[]>(post.platforms, []);
        const selectedAccounts = safeParseJson<string[]>(post.selectedAccounts, []);
        const mediaUrls = safeParseJson<string[]>(post.mediaUrls, []);
        const displayDate = post.scheduledAt || post.publishedAt || post.createdAt;

        return {
          ...post,
          mediaUrls,
          platforms,
          selectedAccounts,
          displayDate: displayDate.toISOString(),
        };
      })
      .filter((post) => {
        if (query.platform) {
          const matchesPlatform =
            post.platforms.includes(query.platform) ||
            post.scheduledJobs.some((j) => j.socialAccount?.platform === query.platform) ||
            post.publishedPosts.some((p) => p.socialAccount?.platform === query.platform);
          if (!matchesPlatform) return false;
        }
        if (query.accountId) {
          const matchesAccount =
            post.selectedAccounts.includes(query.accountId) ||
            post.scheduledJobs.some((j) => j.socialAccount?.id === query.accountId) ||
            post.publishedPosts.some((p) => p.socialAccount?.id === query.accountId);
          if (!matchesAccount) return false;
        }
        return true;
      });

    const postsByDate: Record<string, typeof filteredPosts> = {};
    for (const post of filteredPosts) {
      const key = format(new Date(post.displayDate), 'yyyy-MM-dd');
      if (!postsByDate[key]) postsByDate[key] = [];
      postsByDate[key].push(post);
    }

    return NextResponse.json({
      posts: filteredPosts,
      postsByDate,
      dateRange: { start: startDate, end: endDate },
      view: query.view,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(formatZodError(error), { status: 400 });
    }
    console.error('Error fetching calendar:', error);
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
      return NextResponse.json({ error: 'Insufficient permissions to create content tasks' }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const validated = createTaskSchema.parse(body);

    if (!validated.name?.trim() && !validated.caption.trim()) {
      return NextResponse.json({ error: 'Please provide a post title or caption' }, { status: 400 });
    }

    if (validated.status === 'PENDING_APPROVAL' && !permCheck.permissions?.submitForApproval) {
      return NextResponse.json({ error: 'Insufficient permissions to submit posts for approval' }, { status: 403 });
    }

    if (validated.selectedAccounts.length > 0) {
      for (const accountId of validated.selectedAccounts) {
        const access = await canAccessSocialAccount(
          id,
          session.user.id,
          permCheck.member,
          accountId,
          'canWrite'
        );
        if (!access.account || access.account.status !== 'CONNECTED') {
          return NextResponse.json(
            { error: 'One or more selected social accounts were not found or are not connected' },
            { status: 400 }
          );
        }
        if (!access.allowed) {
          return NextResponse.json(
            { error: `No write permission for account ${access.account.accountName}` },
            { status: 403 }
          );
        }
      }
    }

    let validAssigneeId: string | null = null;
    if (validated.assigneeId) {
      const assigneeMember = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: id, userId: validated.assigneeId } },
      });
      if (!assigneeMember) {
        return NextResponse.json({ error: 'Assigned member is not part of this workspace' }, { status: 400 });
      }
      validAssigneeId = validated.assigneeId;
    }

    const platforms = Array.from(new Set(validated.platforms));
    const scheduledAtDate = validated.scheduledAt ? new Date(validated.scheduledAt) : null;

    const post = await prisma.contentPost.create({
      data: {
        workspaceId: id,
        creatorId: session.user.id,
        name: validated.name || null,
        caption: validated.caption,
        mediaUrls: JSON.stringify([]),
        platforms: JSON.stringify(platforms),
        selectedAccounts: JSON.stringify(validated.selectedAccounts),
        status: validated.status,
        scheduledAt: scheduledAtDate,
        reviewerId: validAssigneeId,
      },
      include: {
        creator: { select: { id: true, name: true, email: true, image: true } },
        reviewer: { select: { id: true, name: true, email: true, image: true } },
      },
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'POST_CREATED',
      action: validated.name
        ? `Created post "${validated.name}" for ${scheduledAtDate ? scheduledAtDate.toLocaleDateString() : 'calendar'}`
        : `Created post for ${scheduledAtDate ? scheduledAtDate.toLocaleDateString() : 'calendar'}`,
      resourceType: 'post',
      resourceId: post.id,
      metadata: {
        name: validated.name,
        scheduledAt: scheduledAtDate?.toISOString() ?? null,
        platforms,
        assigneeId: validAssigneeId,
      },
    });

    if (validAssigneeId && validAssigneeId !== session.user.id) {
      await createNotification({
        workspaceId: id,
        userId: validAssigneeId,
        type: validated.status === 'PENDING_APPROVAL' ? 'POST_SUBMITTED_FOR_REVIEW' : 'WORK_ASSIGNED',
        title: validated.status === 'PENDING_APPROVAL' ? 'Post Submitted for Review' : 'New Post Work Assigned',
        message: `${session.user.name || session.user.email} assigned "${validated.name || validated.caption.slice(0, 60)}" to you`,
        data: { postId: post.id },
        sendEmailNotification: false,
      }).catch((err) => console.error('[Calendar] Failed to notify assignee:', err));
    }

    return NextResponse.json(
      {
        ...post,
        mediaUrls: [],
        platforms,
        selectedAccounts: validated.selectedAccounts,
        displayDate: (post.scheduledAt || post.createdAt).toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(formatZodError(error), { status: 400 });
    }
    console.error('Error creating calendar task:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
