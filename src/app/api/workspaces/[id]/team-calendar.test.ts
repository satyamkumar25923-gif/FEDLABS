import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';

vi.mock('next-auth', () => ({
  getServerSession: vi.fn(),
}));

vi.mock('@/lib/rbac', () => ({
  getEffectivePermissions: vi.fn(),
  hasWorkspacePermission: vi.fn(),
  PERMISSION_CATALOG: [
    { key: 'manageMembers' },
    { key: 'manageRoles' },
    { key: 'manageContent' },
  ],
  safeParseJson: vi.fn((raw: string | null | undefined, fallback: unknown) => {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }),
}));

vi.mock('@/lib/tokens', () => ({
  issueAuthToken: vi.fn().mockResolvedValue({ rawToken: 'tok_123', expiresAt: new Date() }),
}));

vi.mock('@/lib/email', () => ({
  sendPasswordResetEmail: vi.fn().mockResolvedValue({ sent: true }),
  sendNotificationEmail: vi.fn().mockResolvedValue({ sent: true }),
  getAppBaseUrl: vi.fn(() => 'http://localhost:3001'),
}));

import { hasWorkspacePermission, getEffectivePermissions } from '@/lib/rbac';
import { GET as eventsGet, POST as eventsPost } from '@/app/api/workspaces/[id]/events/route';
import {
  PUT as eventPut,
  DELETE as eventDelete,
} from '@/app/api/workspaces/[id]/events/[eventId]/route';
import {
  POST as membersPost,
  PUT as membersPut,
  DELETE as membersDelete,
} from '@/app/api/workspaces/[id]/members/route';

describe('Calendar Events & Team Members APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'admin-1', name: 'Admin', email: 'admin@fedlabs.dev' },
    } as never);
    vi.mocked(prisma.activityLog.create).mockResolvedValue({} as never);
    vi.mocked(prisma.notification.create).mockResolvedValue({} as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-2',
      email: 'member@fedlabs.dev',
      name: 'Member Two',
    } as never);
    vi.mocked(prisma.workspace.findUnique).mockResolvedValue({ name: 'Demo Workspace' } as never);
  });

  it('POST /events accepts datetime-local values and multi-member attendees', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-1',
      workspaceId: 'ws-1',
      userId: 'admin-1',
      role: 'ADMIN',
      workspace: { id: 'ws-1', name: 'Demo Workspace' },
    } as never);
    vi.mocked(prisma.workspaceMember.findMany).mockResolvedValue([
      { userId: 'admin-1' },
      { userId: 'user-2' },
    ] as never);
    vi.mocked(prisma.calendarEvent.create).mockResolvedValue({
      id: 'ev-1',
      workspaceId: 'ws-1',
      creatorId: 'admin-1',
      title: 'Campaign Kickoff',
      description: 'Review launch calendar',
      startTime: new Date('2026-12-20T09:00:00.000Z'),
      endTime: new Date('2026-12-20T10:30:00.000Z'),
      category: 'MEETING',
      color: '#FF6B35',
      isAllDay: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      creator: { id: 'admin-1', name: 'Admin', email: 'admin@fedlabs.dev', image: null },
      attendees: [
        { id: 'ea-1', userId: 'admin-1', user: { id: 'admin-1', name: 'Admin', email: 'admin@fedlabs.dev', image: null } },
        { id: 'ea-2', userId: 'user-2', user: { id: 'user-2', name: 'Member Two', email: 'member@fedlabs.dev', image: null } },
      ],
    } as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/events', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Campaign Kickoff',
        description: 'Review launch calendar',
        startTime: '2026-12-20T09:00',
        endTime: '2026-12-20T10:30',
        category: 'MEETING',
        color: '#FF6B35',
        isAllDay: false,
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        attendeeIds: ['admin-1', 'user-2'],
      }),
    });

    const res = await eventsPost(req, { params: Promise.resolve({ id: 'ws-1' }) });
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.title).toBe('Campaign Kickoff');
    expect(data.attendees).toHaveLength(2);
    expect(prisma.calendarEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          meetingUrl: 'https://meet.google.com/abc-defg-hij',
          attendees: { create: [{ userId: 'admin-1' }, { userId: 'user-2' }] },
        }),
      })
    );
  });

  it('POST /events rejects invalid/unsafe meetingUrl with 400', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-1',
      workspaceId: 'ws-1',
      userId: 'admin-1',
      role: 'ADMIN',
    } as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/events', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Bad Link Meeting',
        startTime: '2026-12-20T09:00',
        endTime: '2026-12-20T10:00',
        category: 'MEETING',
        meetingUrl: 'javascript:alert(1)',
      }),
    });

    const res = await eventsPost(req, { params: Promise.resolve({ id: 'ws-1' }) });
    expect(res.status).toBe(400);
  });

  it('POST /events rejects endTime <= startTime with 400', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-1',
      workspaceId: 'ws-1',
      userId: 'admin-1',
      role: 'ADMIN',
    } as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/events', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Bad Range',
        startTime: '2026-12-20T14:00',
        endTime: '2026-12-20T13:00',
        category: 'TASK',
      }),
    });

    const res = await eventsPost(req, { params: Promise.resolve({ id: 'ws-1' }) });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toMatch(/after start time/i);
  });

  it('POST /events rejects attendeeIds outside the workspace with 400', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-1',
      workspaceId: 'ws-1',
      userId: 'admin-1',
      role: 'ADMIN',
    } as never);
    vi.mocked(prisma.workspaceMember.findMany).mockResolvedValue([] as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/events', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Cross-workspace leak',
        startTime: '2026-12-20T09:00',
        endTime: '2026-12-20T10:00',
        attendeeIds: ['outsider-user'],
      }),
    });

    const res = await eventsPost(req, { params: Promise.resolve({ id: 'ws-1' }) });
    expect(res.status).toBe(400);
  });

  it('GET /events supports explicit start/end bounds and memberId filter', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-1',
      workspaceId: 'ws-1',
      userId: 'admin-1',
      role: 'ADMIN',
    } as never);
    vi.mocked(prisma.calendarEvent.findMany).mockResolvedValue([] as never);

    const req = new NextRequest(
      'http://localhost:3001/api/workspaces/ws-1/events?view=month&start=2026-11-29T00:00:00.000Z&end=2027-01-02T23:59:59.999Z&category=MEETING&memberId=user-2'
    );

    const res = await eventsGet(req, { params: Promise.resolve({ id: 'ws-1' }) });
    expect(res.status).toBe(200);
    expect(prisma.calendarEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workspaceId: 'ws-1',
          category: 'MEETING',
          attendees: { some: { userId: 'user-2' } },
        }),
      })
    );
  });

  it('PUT /events/[eventId] updates attendees atomically', async () => {
    vi.mocked(hasWorkspacePermission).mockResolvedValue({
      allowed: true,
      member: { id: 'wm-1', userId: 'admin-1', role: 'ADMIN' },
      permissions: null,
    } as never);
    vi.mocked(prisma.calendarEvent.findUnique).mockResolvedValue({
      id: 'ev-1',
      workspaceId: 'ws-1',
      creatorId: 'admin-1',
      startTime: new Date('2026-12-20T09:00:00Z'),
      endTime: new Date('2026-12-20T10:00:00Z'),
      isAllDay: false,
      attendees: [{ userId: 'admin-1' }],
    } as never);
    vi.mocked(prisma.workspaceMember.findMany).mockResolvedValue([
      { userId: 'user-2' },
    ] as never);
    vi.mocked(prisma.eventAttendee.deleteMany).mockResolvedValue({ count: 1 } as never);
    vi.mocked(prisma.eventAttendee.createMany).mockResolvedValue({ count: 1 } as never);
    vi.mocked(prisma.calendarEvent.update).mockResolvedValue({
      id: 'ev-1',
      title: 'Updated Title',
      startTime: new Date('2026-12-20T09:00:00Z'),
      endTime: new Date('2026-12-20T11:00:00Z'),
      attendees: [{ userId: 'user-2', user: { id: 'user-2', name: 'Member Two', email: 'member@fedlabs.dev', image: null } }],
    } as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/events/ev-1', {
      method: 'PUT',
      body: JSON.stringify({
        title: 'Updated Title',
        description: null,
        endTime: '2026-12-20T11:00:00Z',
        attendeeIds: ['user-2'],
      }),
    });

    const res = await eventPut(req, {
      params: Promise.resolve({ id: 'ws-1', eventId: 'ev-1' }),
    });

    expect(res.status).toBe(200);
    expect(prisma.eventAttendee.deleteMany).toHaveBeenCalledWith({
      where: { eventId: 'ev-1', userId: { notIn: ['user-2'] } },
    });
    expect(prisma.eventAttendee.createMany).toHaveBeenCalledWith({
      data: [{ eventId: 'ev-1', userId: 'user-2' }],
    });
  });

  it('DELETE /events/[eventId] blocks non-creator without manageContent', async () => {
    vi.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-2', name: 'Creator', email: 'creator@fedlabs.dev' },
    } as never);
    vi.mocked(hasWorkspacePermission).mockResolvedValue({
      allowed: false,
      member: { id: 'wm-2', userId: 'user-2', role: 'CONTENT_CREATOR' },
      permissions: null,
    } as never);
    vi.mocked(prisma.calendarEvent.findUnique).mockResolvedValue({
      id: 'ev-1',
      workspaceId: 'ws-1',
      creatorId: 'admin-1',
      attendees: [],
    } as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/events/ev-1', {
      method: 'DELETE',
    });

    const res = await eventDelete(req, {
      params: Promise.resolve({ id: 'ws-1', eventId: 'ev-1' }),
    });
    expect(res.status).toBe(403);
  });

  it('POST /members adds a new collaborator with department and availability', async () => {
    vi.mocked(hasWorkspacePermission).mockResolvedValue({
      allowed: true,
      member: {
        id: 'wm-1',
        userId: 'admin-1',
        role: 'ADMIN',
        workspace: { id: 'ws-1', name: 'Demo Workspace' },
      },
      permissions: null,
    } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null);
    vi.mocked(prisma.user.create).mockResolvedValue({
      id: 'user-new',
      email: 'alex@fedlabs.dev',
      name: 'Alex Rivera',
    } as never);
    vi.mocked(prisma.workspaceMember.create).mockResolvedValue({
      id: 'wm-new',
      workspaceId: 'ws-1',
      userId: 'user-new',
      role: 'MARKETING_MANAGER',
      department: 'Growth',
      availability: 'AVAILABLE',
      permissions: '{}',
      user: { id: 'user-new', email: 'alex@fedlabs.dev', name: 'Alex Rivera', image: null },
    } as never);
    vi.mocked(prisma.workspaceInvitation.updateMany).mockResolvedValue({ count: 0 } as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/members', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alex Rivera',
        email: 'Alex@fedlabs.dev',
        role: 'MARKETING_MANAGER',
        department: 'Growth',
        availability: 'AVAILABLE',
      }),
    });

    const res = await membersPost(req, { params: Promise.resolve({ id: 'ws-1' }) });
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.accountCreated).toBe(true);
    expect(data.department).toBe('Growth');
    expect(data.availability).toBe('AVAILABLE');
  });

  it('PUT /members updates member name, department, and availability', async () => {
    vi.mocked(hasWorkspacePermission).mockResolvedValue({
      allowed: true,
      member: { id: 'wm-1', userId: 'admin-1', role: 'ADMIN' },
      permissions: null,
    } as never);
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-2',
      workspaceId: 'ws-1',
      userId: 'user-2',
      role: 'CONTENT_CREATOR',
      permissions: '{}',
      workspace: { name: 'Demo Workspace', ownerId: 'admin-1' },
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);
    vi.mocked(prisma.workspaceMember.update).mockResolvedValue({
      id: 'wm-2',
      workspaceId: 'ws-1',
      userId: 'user-2',
      role: 'REVIEWER',
      department: 'Brand Studio',
      availability: 'BUSY',
      permissions: '{}',
      user: { id: 'user-2', name: 'Sam Lee', email: 'member@fedlabs.dev', image: null },
    } as never);
    vi.mocked(getEffectivePermissions).mockResolvedValue({} as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/members', {
      method: 'PUT',
      body: JSON.stringify({
        userId: 'user-2',
        name: 'Sam Lee',
        role: 'REVIEWER',
        department: 'Brand Studio',
        availability: 'BUSY',
      }),
    });

    const res = await membersPut(req, { params: Promise.resolve({ id: 'ws-1' }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.department).toBe('Brand Studio');
    expect(data.availability).toBe('BUSY');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-2' },
      data: { name: 'Sam Lee' },
    });
  });

  it('DELETE /members clears workspace event assignments without deleting events', async () => {
    vi.mocked(hasWorkspacePermission).mockResolvedValue({
      allowed: true,
      member: {
        id: 'wm-1',
        userId: 'admin-1',
        role: 'ADMIN',
        workspace: { ownerId: 'admin-1' },
      },
      permissions: null,
    } as never);
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-2',
      workspaceId: 'ws-1',
      userId: 'user-2',
      user: { id: 'user-2', name: 'Sam Lee', email: 'member@fedlabs.dev' },
    } as never);
    vi.mocked(prisma.$transaction).mockResolvedValueOnce([{ count: 2 }, {}] as never);

    const req = new NextRequest(
      'http://localhost:3001/api/workspaces/ws-1/members?userId=user-2',
      { method: 'DELETE' }
    );

    const res = await membersDelete(req, { params: Promise.resolve({ id: 'ws-1' }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.removedEventAssignments).toBe(2);
    expect(prisma.calendarEvent.delete).not.toHaveBeenCalled();
  });
});
