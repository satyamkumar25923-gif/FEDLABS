import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMember } from "@/lib/auth-utils";
import DashboardLayout from "../DashboardLayout";
import { ActivityContent } from "./activity-content";

interface PageProps {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ type?: string; page?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { workspaceId } = await params;
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { name: true },
  });
  return {
    title: workspace ? `Activity | ${workspace.name} | Unify` : "Activity | Unify",
  };
}

export default async function ActivityPage({ params, searchParams }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const { workspaceId } = await params;
  const { type, page } = await searchParams;

  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member || member.role !== "ADMIN") {
    redirect(`/dashboard/${workspaceId}`);
  }

  const pageNum = parseInt(page || "1", 10);
  const limit = 50;

  const where: Record<string, unknown> = { workspaceId };
  if (type) where.type = type;

  const [activitiesRaw, total, members] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (pageNum - 1) * limit,
      take: limit,
    }),
    prisma.activityLog.count({ where }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
    }),
  ]);

  const activities = activitiesRaw.map((a) => ({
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
      <ActivityContent
        activities={activities}
        total={total}
        page={pageNum}
        limit={limit}
        filterType={type}
        members={members}
        workspaceId={workspaceId}
      />
    </DashboardLayout>
  );
}