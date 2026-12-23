import { prisma } from './prisma';
import { createActivityLog, createNotification } from './auth-utils';
import { safeParseJson } from './rbac';
import { ensureValidSocialAccountToken, handlePlatformAuthError } from './social/tokens';
import { PlatformAuthError, publishToSocialPlatform } from './social/publishers';

export interface JobExecutionResult {
  jobId: string;
  postId: string;
  platform: string;
  success: boolean;
  platformPostId?: string;
  error?: string;
  skipped?: boolean;
}

const globalForScheduler = globalThis as unknown as {
  schedulerTimer?: ReturnType<typeof setInterval>;
  schedulerRunning?: boolean;
};

/**
 * Atomically claims and executes all due scheduled publishing jobs.
 * Safe for concurrent execution across workers or cron invocations.
 */
export async function processDueScheduledJobs(options?: {
  limit?: number;
  now?: Date;
}): Promise<JobExecutionResult[]> {
  const now = options?.now ?? new Date();
  const limit = options?.limit ?? 50;
  const staleLockCutoff = new Date(now.getTime() - 5 * 60 * 1000);

  // Recover jobs stuck in 'publishing' longer than 5 minutes
  await prisma.scheduledJob.updateMany({
    where: {
      status: 'publishing',
      lockedAt: { lt: staleLockCutoff },
    },
    data: {
      status: 'failed',
      lockedAt: null,
      nextRetryAt: now,
      error: 'Recovered from stale publishing lock',
    },
  });

  const candidates = await prisma.scheduledJob.findMany({
    where: {
      OR: [
        {
          status: 'pending',
          scheduledAt: { lte: now },
        },
        {
          status: 'failed',
          nextRetryAt: { not: null, lte: now },
        },
      ],
    },
    include: {
      post: true,
      socialAccount: true,
    },
    orderBy: { scheduledAt: 'asc' },
    take: limit,
  });

  const results: JobExecutionResult[] = [];

  for (const candidate of candidates) {
    if (candidate.attempts >= candidate.maxAttempts) {
      continue;
    }

    // Refuse to publish posts that are not approved/scheduled
    if (!['SCHEDULED', 'PUBLISHING'].includes(candidate.post.status)) {
      await prisma.scheduledJob.updateMany({
        where: { id: candidate.id, status: candidate.status },
        data: { status: 'cancelled', nextRetryAt: null, lockedAt: null },
      });
      continue;
    }

    // Atomic compare-and-swap claim to prevent duplicate publishing
    const claim = await prisma.scheduledJob.updateMany({
      where: {
        id: candidate.id,
        status: candidate.status,
      },
      data: {
        status: 'publishing',
        lockedAt: now,
        lastAttemptAt: now,
      },
    });

    if (claim.count === 0) {
      results.push({
        jobId: candidate.id,
        postId: candidate.postId,
        platform: candidate.platform,
        success: false,
        skipped: true,
        error: 'Claimed by another worker',
      });
      continue;
    }

    // Check idempotency: never publish twice for the same post + social account
    const existingPublished = await prisma.publishedPost.findFirst({
      where: {
        postId: candidate.postId,
        socialAccountId: candidate.socialAccountId,
        status: 'published',
      },
    });

    if (existingPublished) {
      await prisma.scheduledJob.update({
        where: { id: candidate.id },
        data: {
          status: 'published',
          platformPostId: existingPublished.platformPostId,
          publishedAt: existingPublished.publishedAt,
          lockedAt: null,
          nextRetryAt: null,
        },
      });
      results.push({
        jobId: candidate.id,
        postId: candidate.postId,
        platform: candidate.platform,
        success: true,
        platformPostId: existingPublished.platformPostId,
        skipped: true,
      });
      continue;
    }

    await prisma.contentPost.updateMany({
      where: { id: candidate.postId, status: 'SCHEDULED' },
      data: { status: 'PUBLISHING' },
    });

    try {
      const accessToken = await ensureValidSocialAccountToken(candidate.socialAccount);
      const mediaUrls = safeParseJson<string[]>(candidate.post.mediaUrls, []);

      const { platformPostId, platformUrl } = await publishToSocialPlatform(
        candidate.socialAccount,
        accessToken,
        candidate.post.caption,
        mediaUrls
      );

      await prisma.$transaction(async (tx) => {
        await tx.scheduledJob.update({
          where: { id: candidate.id },
          data: {
            status: 'published',
            platformPostId,
            publishedAt: new Date(),
            attempts: candidate.attempts + 1,
            lockedAt: null,
            nextRetryAt: null,
            error: null,
          },
        });

        await tx.publishedPost.create({
          data: {
            postId: candidate.postId,
            socialAccountId: candidate.socialAccountId,
            platform: candidate.platform,
            platformPostId,
            platformUrl,
            status: 'published',
          },
        });

        const siblingJobs = await tx.scheduledJob.findMany({
          where: { postId: candidate.postId, status: { not: 'cancelled' } },
        });

        const allPublished = siblingJobs.length > 0 && siblingJobs.every((j) => j.status === 'published');
        if (allPublished) {
          await tx.contentPost.update({
            where: { id: candidate.postId },
            data: { status: 'PUBLISHED', publishedAt: new Date() },
          });
        }
      });

      await createActivityLog({
        workspaceId: candidate.workspaceId,
        userId: candidate.post.creatorId,
        type: 'POST_PUBLISHED',
        action: `Published post to ${candidate.platform} (${candidate.socialAccount.accountName})`,
        resourceType: 'post',
        resourceId: candidate.postId,
        metadata: { platform: candidate.platform, platformPostId, platformUrl },
      });

      await createNotification({
        workspaceId: candidate.workspaceId,
        userId: candidate.post.creatorId,
        type: 'POST_PUBLISHED',
        title: 'Post Published',
        message: `Your post was published to ${candidate.platform} (${candidate.socialAccount.accountName})`,
        data: { postId: candidate.postId, platform: candidate.platform, platformPostId },
      });

      results.push({
        jobId: candidate.id,
        postId: candidate.postId,
        platform: candidate.platform,
        success: true,
        platformPostId,
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      const nextAttempts = candidate.attempts + 1;
      const exhausted = nextAttempts >= candidate.maxAttempts;

      if (err instanceof PlatformAuthError) {
        await handlePlatformAuthError(candidate.socialAccount, errorMessage);
      }

      const backoffMs = 60_000 * Math.pow(2, Math.max(0, nextAttempts - 1));
      const nextRetryAt = exhausted ? null : new Date(Date.now() + backoffMs);

      await prisma.scheduledJob.update({
        where: { id: candidate.id },
        data: {
          status: 'failed',
          error: errorMessage,
          attempts: nextAttempts,
          lockedAt: null,
          nextRetryAt,
        },
      });

      if (exhausted) {
        const siblingJobs = await prisma.scheduledJob.findMany({
          where: { postId: candidate.postId, status: { not: 'cancelled' } },
        });
        const anyPendingOrRetrying = siblingJobs.some(
          (j) => j.status === 'pending' || j.status === 'publishing' || (j.status === 'failed' && j.nextRetryAt !== null)
        );
        if (!anyPendingOrRetrying) {
          await prisma.contentPost.update({
            where: { id: candidate.postId },
            data: { status: 'FAILED' },
          });
        }

        await createActivityLog({
          workspaceId: candidate.workspaceId,
          userId: candidate.post.creatorId,
          type: 'POST_FAILED',
          action: `Failed to publish to ${candidate.platform} after ${candidate.maxAttempts} attempts`,
          resourceType: 'post',
          resourceId: candidate.postId,
          metadata: { platform: candidate.platform, error: errorMessage },
        });

        await createNotification({
          workspaceId: candidate.workspaceId,
          userId: candidate.post.creatorId,
          type: 'POST_PUBLISH_FAILED',
          title: 'Publishing Failed',
          message: `Failed to publish your post to ${candidate.platform}: ${errorMessage}`,
          data: { postId: candidate.postId, platform: candidate.platform, error: errorMessage },
        });
      }

      results.push({
        jobId: candidate.id,
        postId: candidate.postId,
        platform: candidate.platform,
        success: false,
        error: errorMessage,
      });
    }
  }

  return results;
}

/**
 * Starts an in-process persistent background scheduler poller in the Node.js runtime.
 */
export function startBackgroundScheduler(intervalMs = 30_000) {
  if (globalForScheduler.schedulerTimer) {
    return;
  }

  const tick = async () => {
    if (globalForScheduler.schedulerRunning) return;
    globalForScheduler.schedulerRunning = true;
    try {
      await processDueScheduledJobs();
    } catch (err) {
      console.error('[Scheduler] Background run failed:', err);
    } finally {
      globalForScheduler.schedulerRunning = false;
    }
  };

  globalForScheduler.schedulerTimer = setInterval(tick, intervalMs);
  if (typeof globalForScheduler.schedulerTimer.unref === 'function') {
    globalForScheduler.schedulerTimer.unref();
  }
}
