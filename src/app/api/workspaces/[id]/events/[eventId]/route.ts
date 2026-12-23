import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog, createNotification } from '@/lib/auth-utils';
import { hasWorkspacePermission } from '@/lib/rbac';
import {
  eventInclude,
  formatZodError,
  resolveWorkspaceAttendees,
  updateEventSchema,
  validateEventRange,
} from '@/lib/calendar-events';
import { z } from 'zod';

type Params = { params: Promise<{ id: string; eventId: string }> };

/**
 * Event creators can always modify their own events. Admins (and anyone granted the
 * `manageContent` permission, e.g. Marketing Managers) can modify any workspace event.
 */
async function loadEditableEvent(workspaceId: string, eventId: string, userId: string) {
  const access = await hasWorkspacePermission(workspaceId, userId, 'manageContent');
  if (!access.member) {
    return { error: NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 }) };
  }

  const event = await prisma.calendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: { select: { userId: true } } },
  });
  if (!event || event.workspaceId !== workspaceId) {
    return { error: NextResponse.json({ error: 'Event not found' }, { status: 404 }) };
  }

  const isCreator = event.creatorId === userId;
  if (!isCreator && access.member.role !== 'ADMIN' && !access.allowed) {
    return { error: NextResponse.json({ error: 'Insufficient permissions to modify this event' }, { status: 403 }) };
  }

  return { event, member: access.member };
}

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, eventId } = await params;

    const member = await getWorkspaceMember(id, session.user.id);
    if (!member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }

    const event = await prisma.calendarEvent.findUnique({
      where: { id: eventId },
      include: eventInclude,
    });

    if (!event || event.workspaceId !== id) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    return NextResponse.json(event);
  } catch (error) {
    console.error('Error fetching event:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, eventId } = await params;

    const loaded = await loadEditableEvent(id, eventId, session.user.id);
    if ('error' in loaded) return loaded.error;
    const { event } = loaded;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const validated = updateEventSchema.parse(body);

    const startTime = validated.startTime ? new Date(validated.startTime) : event.startTime;
    const endTime = validated.endTime ? new Date(validated.endTime) : event.endTime;
    const isAllDay = validated.isAllDay ?? event.isAllDay;
    const rangeError = validateEventRange(startTime, endTime, isAllDay);
    if (rangeError) {
      return NextResponse.json({ error: rangeError }, { status: 400 });
    }

    let newAttendeeIds: string[] | undefined;
    if (validated.attendeeIds !== undefined) {
      const attendees = await resolveWorkspaceAttendees(id, validated.attendeeIds);
      if (!attendees.ok) {
        return NextResponse.json(
          { error: 'Some assigned members are not part of this workspace', invalidAttendeeIds: attendees.invalid },
          { status: 400 }
        );
      }
      newAttendeeIds = attendees.userIds;
    }

    const updateData: Record<string, unknown> = {};
    if (validated.title !== undefined) updateData.title = validated.title;
    if (validated.description !== undefined) updateData.description = validated.description || null;
    if (validated.startTime !== undefined) updateData.startTime = startTime;
    if (validated.endTime !== undefined) updateData.endTime = endTime;
    if (validated.category !== undefined) updateData.category = validated.category;
    if (validated.color !== undefined) updateData.color = validated.color;
    if (validated.isAllDay !== undefined) updateData.isAllDay = validated.isAllDay;
    if (validated.meetingUrl !== undefined) updateData.meetingUrl = validated.meetingUrl;

    // Replace attendees atomically with the event update so the event never ends up
    // half-updated (e.g. attendees removed but new ones not inserted).
    const updatedEvent = await prisma.$transaction(async (tx) => {
      if (newAttendeeIds !== undefined) {
        await tx.eventAttendee.deleteMany({
          where: { eventId, userId: { notIn: newAttendeeIds } },
        });
        const existing = new Set(event.attendees.map((a) => a.userId));
        const toAdd = newAttendeeIds.filter((uid) => !existing.has(uid));
        if (toAdd.length > 0) {
          await tx.eventAttendee.createMany({
            data: toAdd.map((userId) => ({ eventId, userId })),
          });
        }
      }
      return tx.calendarEvent.update({
        where: { id: eventId },
        data: updateData,
        include: eventInclude,
      });
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'EVENT_UPDATED',
      action: `Updated event "${updatedEvent.title}"`,
      resourceType: 'event',
      resourceId: eventId,
      metadata: { ...validated },
    });

    if (newAttendeeIds !== undefined) {
      const previous = new Set(event.attendees.map((a) => a.userId));
      const added = newAttendeeIds.filter((uid) => !previous.has(uid) && uid !== session.user.id);
      await Promise.all(
        added.map((userId) =>
          createNotification({
            workspaceId: id,
            userId,
            type: 'EVENT_ASSIGNED',
            title: 'You were added to an event',
            message: `${session.user.name || session.user.email || 'A teammate'} assigned you to "${updatedEvent.title}" on ${updatedEvent.startTime.toUTCString()}`,
            data: { eventId },
            sendEmailNotification: false,
          }).catch((err) => console.error('[Events] Failed to notify attendee:', err))
        )
      );
    }

    return NextResponse.json(updatedEvent);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(formatZodError(error), { status: 400 });
    }
    console.error('Error updating event:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, eventId } = await params;

    const loaded = await loadEditableEvent(id, eventId, session.user.id);
    if ('error' in loaded) return loaded.error;
    const { event } = loaded;

    // EventAttendee rows cascade on delete.
    await prisma.calendarEvent.delete({ where: { id: eventId } });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'EVENT_DELETED',
      action: `Deleted event "${event.title}"`,
      resourceType: 'event',
      resourceId: eventId,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting event:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
