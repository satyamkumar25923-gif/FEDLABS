import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMember } from "@/lib/auth-utils";
import { getEffectivePermissions, safeParseJson } from "@/lib/rbac";
import { sanitizeInvitationForClient } from "@/lib/invitations";
import { getGmailConnectionSummary } from "@/lib/google-gmail";
import DashboardLayout from "../DashboardLayout";
import { TeamContent } from "./team-content";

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
    title: workspace ? `Team | ${workspace.name} | Unify` : "Team | Unify",
  };
}

export default async function TeamPage({ params }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const { workspaceId } = await params;

  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member) {
    redirect("/auth/signin");
  }

  const [membersRaw, invitationsRaw, roles, eventsRaw, effectivePermissions, gmailConnection] =
    await Promise.all([
      prisma.workspaceMember.findMany({
        where: { workspaceId },
        include: {
          user: {
            select: { id: true, name: true, email: true, image: true, createdAt: true },
          },
        },
        orderBy: { joinedAt: "asc" },
      }),
      prisma.workspaceInvitation.findMany({
        where: { workspaceId },
        include: {
          sender: {
            select: { id: true, name: true, email: true, image: true },
          },
          recipient: {
            select: { id: true, name: true, email: true, image: true },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.role.findMany({
        where: { workspaceId },
        orderBy: { isSystem: "desc" },
      }),
      prisma.calendarEvent.findMany({
        where: {
          workspaceId,
          endTime: { gte: new Date() },
        },
        include: {
          attendees: {
            include: { user: { select: { id: true, name: true, email: true, image: true } } },
          },
          creator: { select: { id: true, name: true, email: true, image: true } },
        },
        orderBy: { startTime: "asc" },
        take: 50,
      }),
      getEffectivePermissions(workspaceId, member),
      getGmailConnectionSummary(session.user.id),
    ]);

  const members = membersRaw.map((m) => ({
    ...m,
    joinedAt: m.joinedAt.toISOString(),
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
    user: {
      ...m.user,
      createdAt: m.user.createdAt.toISOString(),
    },
  }));

  const now = new Date();
  const expiredIds = invitationsRaw
    .filter((i) => i.status === "PENDING" && i.expiresAt <= now)
    .map((i) => i.id);

  if (expiredIds.length > 0) {
    await prisma.workspaceInvitation.updateMany({
      where: { id: { in: expiredIds }, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
  }

  const invitations = invitationsRaw.map((i) => ({
    ...sanitizeInvitationForClient(i),
    status: i.status === "PENDING" && i.expiresAt <= now ? "EXPIRED" : i.status,
    expiresAt: i.expiresAt.toISOString(),
    otpExpiresAt: i.otpExpiresAt?.toISOString() || null,
    otpSentAt: i.otpSentAt?.toISOString() || null,
    otpVerifiedAt: i.otpVerifiedAt?.toISOString() || null,
    acceptedAt: i.acceptedAt?.toISOString() || null,
    createdAt: i.createdAt.toISOString(),
  }));

  const events = eventsRaw.map((e) => ({
    ...e,
    startTime: e.startTime.toISOString(),
    endTime: e.endTime.toISOString(),
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
    attendees: e.attendees.map((a) => ({
      ...a,
      createdAt: a.createdAt.toISOString(),
      user: {
        ...a.user,
      },
    })),
    creator: {
      ...e.creator,
    },
  }));

  const canManageMembers =
    member.role === "ADMIN" || Boolean(effectivePermissions.manageMembers);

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
      <TeamContent
        members={members.map((m) => ({
          ...m,
          permissions: safeParseJson<Record<string, boolean>>(m.permissions, {}),
        }))}
        invitations={invitations.map((i) => ({
          ...i,
          permissions: safeParseJson<Record<string, boolean>>(i.permissions, {}),
          createdAt: i.createdAt,
          updatedAt: i.updatedAt.toISOString(),
        }))}
        roles={roles.map((r) => ({
          id: r.id,
          name: r.name,
          description: r.description,
          isSystem: r.isSystem,
        }))}
        events={events}
        userRole={member.role}
        canManageMembers={canManageMembers}
        currentUserId={session.user.id}
        workspaceOwnerId={member.workspace?.ownerId || ""}
        workspaceId={workspaceId}
        workspaceSlug={member.workspace?.slug || ""}
        gmailConnection={gmailConnection}
      />
    </DashboardLayout>
  );
}