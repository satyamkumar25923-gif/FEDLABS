import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMember, createActivityLog, createNotification } from '@/lib/auth-utils';
import {
  createEventSchema,
  eventInclude,
  eventQuerySchema,
  formatZodError,
  resolveWorkspaceAttendees,
  validateEventRange,
} from '@/lib/calendar-events';
import { z } from 'zod';

function computeRange(view: 'month' | 'week' | 'day', referenceDate: Date) {
  let startDate: Date;
  let endDate: Date;

  if (view === 'month') {
    const firstOfMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
    startDate = new Date(firstOfMonth);
    startDate.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());
    startDate.setHours(0, 0, 0, 0);

    const lastOfMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0);
    endDate = new Date(lastOfMonth);
    endDate.setDate(lastOfMonth.getDate() + (6 - lastOfMonth.getDay()));
    endDate.setHours(23, 59, 59, 999);
  } else if (view === 'week') {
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

  return { startDate, endDate };
}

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
    const query = eventQuerySchema.parse(Object.fromEntries(searchParams));

    // The client sends an explicit [start, end] range computed in the user's timezone.
    // Fall back to a server-computed range for older callers.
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
      ({ startDate, endDate } = computeRange(query.view, referenceDate));
    }

    // Any event overlapping the range: starts before the range ends AND ends after it starts.
    const where: Record<string, unknown> = {
      workspaceId: id,
      startTime: { lte: endDate },
      endTime: { gte: startDate },
    };

    if (query.category) where.category = query.category;
    if (query.memberId) where.attendees = { some: { userId: query.memberId } };

    const events = await prisma.calendarEvent.findMany({
      where,
      include: eventInclude,
      orderBy: [{ startTime: 'asc' }, { createdAt: 'asc' }],
    });

    return NextResponse.json({ events });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(formatZodError(error), { status: 400 });
    }
    console.error('Error fetching events:', error);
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

    const member = await getWorkspaceMember(id, session.user.id);
    if (!member) {
      return NextResponse.json({ error: 'Workspace not found or access denied' }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const validated = createEventSchema.parse(body);

    const startTime = new Date(validated.startTime);
    const endTime = new Date(validated.endTime);
    const rangeError = validateEventRange(startTime, endTime, validated.isAllDay);
    if (rangeError) {
      return NextResponse.json({ error: rangeError }, { status: 400 });
    }

    const attendees = await resolveWorkspaceAttendees(id, validated.attendeeIds || []);
    if (!attendees.ok) {
      return NextResponse.json(
        { error: 'Some assigned members are not part of this workspace', invalidAttendeeIds: attendees.invalid },
        { status: 400 }
      );
    }

    const event = await prisma.calendarEvent.create({
      data: {
        workspaceId: id,
        creatorId: session.user.id,
        title: validated.title,
        description: validated.description || null,
        startTime,
        endTime,
        category: validated.category,
        color: validated.color || '#FF6B35',
        isAllDay: validated.isAllDay,
        meetingUrl: validated.meetingUrl || null,
        attendees: {
          create: attendees.userIds.map((userId) => ({ userId })),
        },
      },
      include: eventInclude,
    });

    await createActivityLog({
      workspaceId: id,
      userId: session.user.id,
      type: 'EVENT_CREATED',
      action: `Created event "${validated.title}"`,
      resourceType: 'event',
      resourceId: event.id,
      metadata: {
        title: validated.title,
        startTime: startTime.toISOString(),
        category: validated.category,
        meetingUrl: validated.meetingUrl || null,
        attendeeCount: attendees.userIds.length,
      },
    });

    await Promise.all(
      attendees.userIds
        .filter((userId) => userId !== session.user.id)
        .map((userId) =>
          createNotification({
            workspaceId: id,
            userId,
            type: 'EVENT_ASSIGNED',
            title: 'You were added to an event',
            message: `${session.user.name || session.user.email || 'A teammate'} assigned you to "${event.title}" on ${startTime.toUTCString()}`,
            data: { eventId: event.id },
            sendEmailNotification: false,
          }).catch((err) => console.error('[Events] Failed to notify attendee:', err))
        )
    );

    return NextResponse.json(event, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(formatZodError(error), { status: 400 });
    }
    console.error('Error creating event:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
