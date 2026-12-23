import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMember } from "@/lib/auth-utils";
import { getEffectivePermissions } from "@/lib/rbac";
import DashboardLayout from "../DashboardLayout";
import { CalendarContent } from "./calendar-content";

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
    title: workspace ? `Calendar | ${workspace.name} | Unify` : "Calendar | Unify",
  };
}

export default async function CalendarPage({ params }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const { workspaceId } = await params;

  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member) {
    redirect("/auth/signin");
  }

  const [members, socialAccounts, effectivePermissions] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.socialAccount.findMany({
      where: { workspaceId, status: "CONNECTED" },
      select: {
        id: true,
        platform: true,
        accountName: true,
      },
    }),
    getEffectivePermissions(workspaceId, member),
  ]);

  const serializedMembers = members.map((m) => ({
    id: m.id,
    userId: m.userId,
    role: m.role,
    department: m.department,
    availability: m.availability,
    user: m.user,
  }));

  const canManageAllEvents =
    member.role === "ADMIN" || Boolean(effectivePermissions.manageContent);
  const canCreatePost =
    member.role === "ADMIN" || Boolean(effectivePermissions.createContent);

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
      <CalendarContent
        members={serializedMembers}
        socialAccounts={socialAccounts}
        userRole={member.role}
        currentUserId={session.user.id}
        canManageAllEvents={canManageAllEvents}
        canCreatePost={canCreatePost}
        workspaceId={workspaceId}
      />
    </DashboardLayout>
  );
}
