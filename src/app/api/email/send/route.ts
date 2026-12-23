import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { sendNotificationEmail } from '@/lib/email';
import { getWorkspaceMember } from '@/lib/auth-utils';

const sendNotificationSchema = z.object({
  workspaceId: z.string().min(1).optional(),
  recipientUserId: z.string().min(1).optional(),
  to: z.string().trim().email('Valid recipient email address is required').optional(),
  title: z.string().trim().min(1, 'Subject/title is required').max(150),
  message: z.string().trim().min(1, 'Message is required').max(4000),
  actionUrl: z.string().url().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = checkRateLimit(getClientKey(request, `email:${session.user.id}`), {
      windowMs: 15 * 60 * 1000,
      maxRequests: 30,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many email requests. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const validated = sendNotificationSchema.parse(body);

    let workspaceName: string | undefined;
    if (validated.workspaceId) {
      const member = await getWorkspaceMember(validated.workspaceId, session.user.id);
      if (!member) {
        return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
      }
      workspaceName = member.workspace?.name;
    }

    let recipientEmail = validated.to;
    let recipientName: string | null | undefined;

    if (validated.recipientUserId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: validated.recipientUserId },
        select: { email: true, name: true },
      });
      if (!targetUser) {
        return NextResponse.json({ error: 'Recipient user not found' }, { status: 404 });
      }
      recipientEmail = targetUser.email;
      recipientName = targetUser.name;
    }

    if (!recipientEmail) {
      return NextResponse.json(
        { error: 'Either recipientUserId or a valid to email is required' },
        { status: 400 }
      );
    }

    const result = await sendNotificationEmail({
      to: recipientEmail,
      recipientName,
      title: validated.title,
      message: validated.message,
      workspaceName,
      actionUrl: validated.actionUrl,
    });

    if (!result.sent) {
      return NextResponse.json(
        { error: result.reason || 'Failed to send email', deduped: result.deduped },
        { status: result.deduped ? 429 : 502 }
      );
    }

    return NextResponse.json(
      {
        sent: true,
        messageId: result.messageId,
        to: recipientEmail,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || 'Invalid input', issues: error.issues },
        { status: 400 }
      );
    }
    console.error('Send email route error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
