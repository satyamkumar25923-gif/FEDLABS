import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';

vi.mock('next-auth', () => ({
  getServerSession: vi.fn(),
}));

vi.mock('@/lib/rbac', () => ({
  hasWorkspacePermission: vi.fn(),
  canAccessSocialAccount: vi.fn(),
  getEffectivePermissions: vi.fn(),
  safeParseJson: vi.fn((raw: string | null | undefined, fallback: unknown) => {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }),
}));

vi.mock('@/lib/email', () => ({
  sendNotificationEmail: vi.fn().mockResolvedValue({ sent: true }),
  getAppBaseUrl: vi.fn(() => 'http://localhost:3001'),
}));

import { hasWorkspacePermission } from '@/lib/rbac';
import { GET as calendarGet, POST as calendarPost } from '@/app/api/workspaces/[id]/calendar/route';
import { POST as postsPost } from '@/app/api/workspaces/[id]/posts/route';

describe('Calendar Smart Scheduling & Post Assignment APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'admin-1', name: 'Admin', email: 'admin@fedlabs.dev' },
    } as never);
    vi.mocked(prisma.activityLog.create).mockResolvedValue({} as never);
    vi.mocked(prisma.notification.create).mockResolvedValue({} as never);
    vi.mocked(prisma.workspace.findUnique).mockResolvedValue({ name: 'Demo Workspace' } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-2',
      email: 'member@fedlabs.dev',
      name: 'Member',
    } as never);
  });

  it('POST /calendar creates a post/work assignment without connected social accounts using datetime-local', async () => {
    vi.mocked(hasWorkspacePermission).mockResolvedValue({
      allowed: true,
      member: { id: 'wm-1', userId: 'admin-1', role: 'ADMIN' },
      permissions: { createContent: true, submitForApproval: true },
    } as never);
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-2',
      workspaceId: 'ws-1',
      userId: 'user-2',
      role: 'REVIEWER',
    } as never);
    vi.mocked(prisma.contentPost.create).mockResolvedValue({
      id: 'post-1',
      workspaceId: 'ws-1',
      creatorId: 'admin-1',
      reviewerId: 'user-2',
      name: 'Launch Thread',
      caption: 'Shipping v2 this week!',
      mediaUrls: '[]',
      platforms: '["X","LINKEDIN"]',
      selectedAccounts: '[]',
      status: 'PENDING_APPROVAL',
      scheduledAt: new Date('2026-12-20T10:00:00.000Z'),
      createdAt: new Date(),
      updatedAt: new Date(),
      creator: { id: 'admin-1', name: 'Admin', email: 'admin@fedlabs.dev', image: null },
      reviewer: { id: 'user-2', name: 'Member', email: 'member@fedlabs.dev', image: null },
    } as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/calendar', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Launch Thread',
        caption: 'Shipping v2 this week!',
        scheduledAt: '2026-12-20T10:00',
        platforms: ['X', 'LINKEDIN'],
        selectedAccounts: [],
        assigneeId: 'user-2',
        status: 'PENDING_APPROVAL',
      }),
    });

    const res = await calendarPost(req, { params: Promise.resolve({ id: 'ws-1' }) });
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.name).toBe('Launch Thread');
    expect(data.platforms).toEqual(['X', 'LINKEDIN']);
    expect(data.reviewerId).toBe('user-2');
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
  });

  it('POST /calendar rejects assignee outside workspace with 400', async () => {
    vi.mocked(hasWorkspacePermission).mockResolvedValue({
      allowed: true,
      member: { id: 'wm-1', userId: 'admin-1', role: 'ADMIN' },
      permissions: { createContent: true, submitForApproval: true },
    } as never);
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue(null);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/calendar', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Outsider task',
        caption: 'Draft',
        assigneeId: 'outsider-id',
      }),
    });

    const res = await calendarPost(req, { params: Promise.resolve({ id: 'ws-1' }) });
    expect(res.status).toBe(400);
  });

  it('GET /calendar accepts explicit start/end ISO bounds and returns parsed posts', async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-1',
      workspaceId: 'ws-1',
      userId: 'admin-1',
      role: 'ADMIN',
    } as never);
    vi.mocked(prisma.contentPost.findMany).mockResolvedValue([
      {
        id: 'post-1',
        name: 'Launch Thread',
        caption: 'Copy',
        platforms: '["X"]',
        selectedAccounts: '[]',
        mediaUrls: '[]',
        status: 'DRAFT',
        scheduledAt: new Date('2026-12-20T10:00:00.000Z'),
        publishedAt: null,
        createdAt: new Date('2026-12-16T00:00:00.000Z'),
        scheduledJobs: [],
        publishedPosts: [],
      },
    ] as never);

    const req = new NextRequest(
      'http://localhost:3001/api/workspaces/ws-1/calendar?view=month&start=2026-11-29T00:00:00.000Z&end=2027-01-03T00:00:00.000Z&memberId=user-2'
    );

    const res = await calendarGet(req, { params: Promise.resolve({ id: 'ws-1' }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.posts).toHaveLength(1);
    expect(data.posts[0].platforms).toEqual(['X']);
  });

  it('POST /posts accepts datetime-local scheduledAt and reviewer User.id', async () => {
    vi.mocked(hasWorkspacePermission).mockResolvedValue({
      allowed: true,
      member: { id: 'wm-1', userId: 'admin-1', role: 'ADMIN' },
      permissions: { createContent: true, submitForApproval: true, uploadMedia: true },
    } as never);
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({
      id: 'wm-2',
      workspaceId: 'ws-1',
      userId: 'user-2',
      role: 'REVIEWER',
    } as never);
    vi.mocked(prisma.contentPost.create).mockResolvedValue({
      id: 'post-2',
      name: 'Carousel',
      caption: 'Hello world',
      status: 'PENDING_APPROVAL',
      scheduledAt: new Date('2026-12-22T09:30:00.000Z'),
      mediaUrls: '[]',
      platforms: '["INSTAGRAM"]',
      selectedAccounts: '[]',
      creator: { id: 'admin-1', name: 'Admin', email: 'admin@fedlabs.dev', image: null },
      reviewer: { id: 'user-2', name: 'Member', email: 'member@fedlabs.dev', image: null },
      media: [],
    } as never);

    const req = new NextRequest('http://localhost:3001/api/workspaces/ws-1/posts', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Carousel',
        caption: 'Hello world',
        platforms: ['INSTAGRAM'],
        selectedAccounts: [],
        status: 'PENDING_APPROVAL',
        scheduledAt: '2026-12-22T09:30',
        reviewerId: 'user-2',
      }),
    });

    const res = await postsPost(req, { params: Promise.resolve({ id: 'ws-1' }) });
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.name).toBe('Carousel');
  });
});
