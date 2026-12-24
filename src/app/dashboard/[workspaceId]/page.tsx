import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { format, startOfDay, addDays, subDays } from "date-fns";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMember } from "@/lib/auth-utils";
import { safeParseJson } from "@/lib/rbac";
import DashboardLayout from "./DashboardLayout";
import { OverviewContent } from "./overview-content";

interface PageProps {
  params: Promise<{ workspaceId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { workspaceId } = await params;
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { name: true },
  });
  return {
    title: workspace ? `${workspace.name} | Unify` : "Dashboard | Unify",
  };
}

export default async function DashboardPage({ params }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const { workspaceId } = await params;

  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member) {
    redirect("/auth/signin");
  }

  const today = startOfDay(new Date());
  const windowStart = subDays(today, 6);
  const windowEnd = addDays(today, 8);

  const [
    allPostsForAnalytics,
    recentPostsRaw,
    upcomingPostsRaw,
    connectedAccounts,
    recentActivityRaw,
    activityWindowRows,
    calendarEventsWindow,
    teamMembersRaw,
  ] = await Promise.all([
    prisma.contentPost.findMany({
      where: { workspaceId },
      select: {
        id: true,
        status: true,
        platforms: true,
        creatorId: true,
        reviewerId: true,
        createdAt: true,
        scheduledAt: true,
        publishedAt: true,
      },
    }),
    prisma.contentPost.findMany({
      where: { workspaceId },
      include: {
        creator: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.contentPost.findMany({
      where: {
        workspaceId,
        status: { in: ["SCHEDULED", "APPROVED"] },
        scheduledAt: { not: null, gte: new Date() },
      },
      include: {
        creator: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { scheduledAt: "asc" },
      take: 5,
    }),
    prisma.socialAccount.findMany({
      where: { workspaceId, status: "CONNECTED" },
      select: {
        id: true,
        platform: true,
        accountName: true,
        accountUsername: true,
        owner: { select: { id: true, name: true, email: true, image: true } },
      },
      take: 10,
    }),
    prisma.activityLog.findMany({
      where: { workspaceId },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.activityLog.findMany({
      where: { workspaceId, createdAt: { gte: windowStart, lte: windowEnd } },
      select: { createdAt: true },
    }),
    prisma.calendarEvent.findMany({
      where: {
        workspaceId,
        startTime: { lte: windowEnd },
        endTime: { gte: windowStart },
      },
      select: {
        id: true,
        startTime: true,
        attendees: { select: { userId: true } },
      },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  const countByStatus = (status: string) =>
    allPostsForAnalytics.filter((p) => p.status === status).length;

  const stats = {
    total: allPostsForAnalytics.length,
    drafts: countByStatus("DRAFT"),
    pending: countByStatus("PENDING_APPROVAL"),
    approved: countByStatus("APPROVED"),
    scheduled: countByStatus("SCHEDULED"),
    published: countByStatus("PUBLISHED"),
    failed: countByStatus("FAILED"),
    rejected: countByStatus("REJECTED"),
  };

  // Build 14-day progress timeline (last 6 days + today + next 7 days)
  const timelineDays = Array.from({ length: 14 }, (_, idx) => {
    const dayDate = addDays(windowStart, idx);
    const key = format(dayDate, "yyyy-MM-dd");
    return {
      key,
      label: format(dayDate, "MMM d"),
      shortDay: format(dayDate, "EEE"),
      isToday: idx === 6,
      postsCreated: 0,
      scheduledOrPublished: 0,
      teamActivity: 0,
      calendarEvents: 0,
    };
  });
  const dayMap = new Map(timelineDays.map((d) => [d.key, d]));

  for (const post of allPostsForAnalytics) {
    const createdKey = format(post.createdAt, "yyyy-MM-dd");
    const createdBucket = dayMap.get(createdKey);
    if (createdBucket) createdBucket.postsCreated += 1;

    const targetDate = post.publishedAt || post.scheduledAt;
    if (targetDate) {
      const targetBucket = dayMap.get(format(targetDate, "yyyy-MM-dd"));
      if (targetBucket) targetBucket.scheduledOrPublished += 1;
    }
  }
  for (const act of activityWindowRows) {
    const bucket = dayMap.get(format(act.createdAt, "yyyy-MM-dd"));
    if (bucket) bucket.teamActivity += 1;
  }
  for (const ev of calendarEventsWindow) {
    const bucket = dayMap.get(format(ev.startTime, "yyyy-MM-dd"));
    if (bucket) bucket.calendarEvents += 1;
  }

  // Build platform progress breakdown
  const PLATFORM_KEYS = ["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X"] as const;
  const platformProgress = PLATFORM_KEYS.map((platform) => {
    const matchingPosts = allPostsForAnalytics.filter((p) =>
      safeParseJson<string[]>(p.platforms, []).includes(platform)
    );
    const published = matchingPosts.filter((p) => p.status === "PUBLISHED").length;
    const scheduled = matchingPosts.filter((p) => p.status === "SCHEDULED").length;
    const accounts = connectedAccounts.filter((a) => a.platform === platform).length;
    return {
      platform,
      totalPosts: matchingPosts.length,
      published,
      scheduled,
      connectedAccounts: accounts,
    };
  });

  // Build per-member workload summary
  const memberProgress = teamMembersRaw.map((m) => {
    const postsCreated = allPostsForAnalytics.filter((p) => p.creatorId === m.userId).length;
    const assignedReviews = allPostsForAnalytics.filter((p) => p.reviewerId === m.userId).length;
    const assignedEvents = calendarEventsWindow.filter((ev) =>
      ev.attendees.some((a) => a.userId === m.userId)
    ).length;
    return {
      userId: m.userId,
      name: m.user.name || m.user.email,
      email: m.user.email,
      image: m.user.image,
      role: m.role,
      department: m.department,
      availability: m.availability,
      postsCreated,
      assignedReviews,
      assignedEvents,
      totalItems: postsCreated + assignedReviews + assignedEvents,
    };
  });

  const recentPosts = recentPostsRaw.map((p) => ({
    ...p,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    scheduledAt: p.scheduledAt?.toISOString() || null,
    publishedAt: p.publishedAt?.toISOString() || null,
    rejectedAt: p.rejectedAt?.toISOString() || null,
  }));

  const upcomingPosts = upcomingPostsRaw.map((p) => ({
    ...p,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    scheduledAt: p.scheduledAt?.toISOString() || null,
    publishedAt: p.publishedAt?.toISOString() || null,
    rejectedAt: p.rejectedAt?.toISOString() || null,
  }));

  const recentActivity = recentActivityRaw.map((a) => ({
    ...a,
    createdAt: a.createdAt.toISOString(),
  }));

  return (
    <DashboardLayout
      workspace={{
        id: workspaceId,
        name: member.workspace?.name || "Workspace",
        slug: member.workspace?.slug || "",
        userRole: member.role,
      }}
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        image: session.user.image,
      }}
    >
      <OverviewContent
        stats={stats}
        timeline={timelineDays}
        platformProgress={platformProgress}
        memberProgress={memberProgress}
        recentPosts={recentPosts}
        upcomingPosts={upcomingPosts}
        connectedAccounts={connectedAccounts.slice(0, 4)}
        recentActivity={recentActivity}
        userRole={member.role}
        workspaceId={workspaceId}
      />
    </DashboardLayout>
  );
}
