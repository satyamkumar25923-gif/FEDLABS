import { z } from 'zod';
import { prisma } from './prisma';

/**
 * Shared validation + helpers for workspace calendar events (CalendarEvent / EventAttendee).
 *
 * Dates are accepted as any string that `Date.parse` understands. This covers both
 * `<input type="datetime-local">` values (`2026-12-16T09:30`) and full ISO strings
 * (`2026-12-16T04:00:00.000Z`). The previous `z.string().datetime({ local: true })`
 * validators rejected values coming from the calendar UI, which broke event creation.
 */

export const EVENT_CATEGORIES = ['MEETING', 'TASK', 'REMINDER', 'DEADLINE', 'CALL', 'OTHER'] as const;

export const dateTimeString = z
  .string()
  .min(1, 'Date/time is required')
  .refine((value) => !Number.isNaN(Date.parse(value)), { message: 'Invalid date/time' });

export const eventQuerySchema = z.object({
  view: z.enum(['month', 'week', 'day']).default('month'),
  date: dateTimeString.optional(),
  start: dateTimeString.optional(),
  end: dateTimeString.optional(),
  category: z.enum(EVENT_CATEGORIES).optional(),
  memberId: z.string().min(1).optional(),
});

export const meetingUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(
    (val) => {
      if (val === undefined || val === null) return true;
      if (val.length > 500) return false;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Meeting link must be a valid http(s) URL (e.g. https://meet.google.com/...)' }
  );

export const createEventSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(255),
  description: z.string().max(5000).nullable().optional(),
  startTime: dateTimeString,
  endTime: dateTimeString,
  category: z.enum(EVENT_CATEGORIES).default('MEETING'),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a hex value like #FF6B35').optional(),
  isAllDay: z.boolean().default(false),
  meetingUrl: meetingUrlSchema,
  attendeeIds: z.array(z.string().min(1)).max(100).optional().default([]),
});

export const updateEventSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(255).optional(),
  description: z.string().max(5000).nullable().optional(),
  startTime: dateTimeString.optional(),
  endTime: dateTimeString.optional(),
  category: z.enum(EVENT_CATEGORIES).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a hex value like #FF6B35').optional(),
  isAllDay: z.boolean().optional(),
  meetingUrl: meetingUrlSchema,
  attendeeIds: z.array(z.string().min(1)).max(100).optional(),
});

export const eventInclude = {
  creator: { select: { id: true, name: true, email: true, image: true } },
  attendees: {
    include: {
      user: { select: { id: true, name: true, email: true, image: true } },
    },
  },
} as const;

/** Formats a Zod error into a single human-readable message plus field details. */
export function formatZodError(error: z.ZodError) {
  const details = error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
  const message = details
    .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
    .join('; ');
  return { error: message || 'Invalid request', details };
}

/**
 * Validates that the given time range is sensible. All-day events may start and end
 * on the same instant boundary (normalised to the full day); timed events must end
 * strictly after they start.
 */
export function validateEventRange(start: Date, end: Date, isAllDay: boolean): string | null {
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 'Invalid start or end date';
  }
  if (isAllDay ? end < start : end <= start) {
    return 'End time must be after start time';
  }
  const maxDurationMs = 366 * 24 * 60 * 60 * 1000;
  if (end.getTime() - start.getTime() > maxDurationMs) {
    return 'Events cannot be longer than one year';
  }
  return null;
}

/**
 * Ensures every attendee id is a User.id belonging to a member of this workspace.
 * Returns the de-duplicated list, or an error listing the invalid ids.
 */
export async function resolveWorkspaceAttendees(
  workspaceId: string,
  attendeeIds: string[]
): Promise<{ ok: true; userIds: string[] } | { ok: false; invalid: string[] }> {
  const unique = Array.from(new Set(attendeeIds));
  if (unique.length === 0) return { ok: true, userIds: [] };

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId, userId: { in: unique } },
    select: { userId: true },
  });
  const valid = new Set(members.map((m) => m.userId));
  const invalid = unique.filter((uid) => !valid.has(uid));
  if (invalid.length > 0) return { ok: false, invalid };
  return { ok: true, userIds: unique };
}
