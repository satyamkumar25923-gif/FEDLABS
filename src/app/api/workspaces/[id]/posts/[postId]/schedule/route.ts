import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createActivityLog, createNotification } from '@/lib/auth-utils';
import { canAccessSocialAccount, hasWorkspacePermission } from '@/lib/rbac';
import { dateTimeString } from '@/lib/calendar-events';
import { z } from 'zod';

const scheduleSchema = z.object({
  scheduledAt: dateTimeString,
  socialAccountIds: z.array(z.string().min(1)).min(1),
});

const rescheduleSchema = z.object({
  scheduledAt: dateTimeString,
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

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'schedulePosts');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to schedule posts' }, { status: 403 });
    }

    const post = await prisma.contentPost.findUnique({
      where: { id: postId },
      include: {
        creator: { select: { id: true, name: true, email: true } },
      },
    });

    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    if (post.status !== 'APPROVED') {
      return NextResponse.json(
        { error: `Only approved posts can be scheduled (current status: ${post.status})` },
        { status: 400 }
      );
    }

    const body = await request.json();
    const validated = scheduleSchema.parse(body);
    const uniqueAccountIds = Array.from(new Set(validated.socialAccountIds));
    const scheduledDate = new Date(validated.scheduledAt);

    // Verify every account belongs to workspace, is CONNECTED, and user has publish permission
    const accounts: Array<{ id: string; platform: string; accountName: string; status: string }> = [];
    for (const accountId of uniqueAccountIds) {
      const accessCheck = await canAccessSocialAccount(
        id,
        session.user.id,
        permCheck.member,
        accountId,
        'canPublish'
      );
      if (!accessCheck.account) {
        return NextResponse.json({ error: `Account ${accountId} not found in workspace` }, { status: 400 });
      }
      if (!accessCheck.allowed) {
        return NextResponse.json({ error: `No publish permission for account ${accessCheck.account.accountName}` }, { status: 403 });
      }
      if (accessCheck.account.status !== 'CONNECTED') {
        return NextResponse.json(
          { error: `Account ${accessCheck.account.accountName} is ${accessCheck.account.status.toLowerCase()} and cannot be scheduled` },
          { status: 400 }
        );
      }
      accounts.push(accessCheck.account);
    }

    const scheduledJobs = await prisma.$transaction(async (tx) => {
      // Atomic status transition guard to prevent duplicate concurrent scheduling requests
      const transitioned = await tx.contentPost.updateMany({
        where: { id: postId, status: 'APPROVED' },
        data: {
          status: 'SCHEDULED',
          scheduledAt: scheduledDate,
          selectedAccounts: JSON.stringify(uniqueAccountIds),
        },
      });

      if (transitioned.count === 0) {
        throw new Error('POST_ALREADY_SCHEDULED');
      }

      const jobs = [];
      for (const account of accounts) {
        const job = await tx.scheduledJob.upsert({
          where: {
            postId_socialAccountId: {
              postId,
              socialAccountId: account.id,
            },
          },
          update: {
            platform: account.platform,
            scheduledAt: scheduledDate,
            status: 'pending',
            attempts: 0,
            nextRetryAt: null,
            lockedAt: null,
            error: null,
          },
          create: {
            workspaceId: id,
            postId,
            platform: account.platform,
            socialAccountId: account.id,
            scheduledAt: scheduledDate,
            status: 'pending',
            maxAttempts: 3,
          },
        });
        jobs.push(job);
      }

      return jobs;
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'POST_SCHEDULED',
      action: `Scheduled post for ${scheduledDate.toISOString()}`,
      resourceType: 'post',
      resourceId: postId,
      metadata: { scheduledAt: validated.scheduledAt, accounts: uniqueAccountIds },
    });

    await createNotification({
      workspaceId: id,
      userId: post.creatorId,
      type: 'POST_SCHEDULED',
      title: 'Post Scheduled',
      message: `Your post has been scheduled for ${scheduledDate.toLocaleString()}`,
      data: { postId, scheduledAt: validated.scheduledAt },
    });

    return NextResponse.json(scheduledJobs, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'POST_ALREADY_SCHEDULED') {
      return NextResponse.json({ error: 'Post is already scheduled or no longer approved' }, { status: 409 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || 'Invalid schedule data', issues: error.issues }, { status: 400 });
    }
    console.error('Error scheduling post:', error);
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

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'schedulePosts');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to reschedule posts' }, { status: 403 });
    }

    const post = await prisma.contentPost.findUnique({ where: { id: postId } });
    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    if (post.status !== 'SCHEDULED') {
      return NextResponse.json({ error: 'Only scheduled posts can be rescheduled' }, { status: 400 });
    }

    const body = await request.json();
    const validated = rescheduleSchema.parse(body);
    const newDate = new Date(validated.scheduledAt);

    await prisma.$transaction(async (tx) => {
      await tx.contentPost.update({
        where: { id: postId },
        data: { scheduledAt: newDate },
      });

      await tx.scheduledJob.updateMany({
        where: { postId, status: { in: ['pending', 'failed'] } },
        data: { scheduledAt: newDate, status: 'pending', nextRetryAt: null },
      });
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'POST_SCHEDULED',
      action: `Rescheduled post to ${newDate.toISOString()}`,
      resourceType: 'post',
      resourceId: postId,
      metadata: { scheduledAt: validated.scheduledAt },
    });

    return NextResponse.json({ success: true, scheduledAt: newDate.toISOString() });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error rescheduling post:', error);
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

    const permCheck = await hasWorkspacePermission(id, session.user.id, 'schedulePosts');
    if (!permCheck.member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to cancel scheduled posts' }, { status: 403 });
    }

    const post = await prisma.contentPost.findUnique({ where: { id: postId } });
    if (!post || post.workspaceId !== id) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    if (post.status !== 'SCHEDULED') {
      return NextResponse.json({ error: 'Post is not currently scheduled' }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.scheduledJob.updateMany({
        where: { postId, status: { in: ['pending', 'failed'] } },
        data: { status: 'cancelled', nextRetryAt: null },
      });

      await tx.contentPost.update({
        where: { id: postId },
        data: { status: 'CANCELLED', scheduledAt: null },
      });
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'POST_CANCELLED',
      action: 'Cancelled scheduled post',
      resourceType: 'post',
      resourceId: postId,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error cancelling schedule:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
