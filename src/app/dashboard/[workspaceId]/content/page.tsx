import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMember } from "@/lib/auth-utils";
import DashboardLayout from "../DashboardLayout";
import { ContentList } from "./content-list";

interface PageProps {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ status?: string; page?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { workspaceId } = await params;
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { name: true },
  });
  return {
    title: workspace ? `Content | ${workspace.name} | Unify` : "Content | Unify",
  };
}

export default async function ContentPage({ params, searchParams }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const { workspaceId } = await params;
  const { status, page } = await searchParams;

  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member) {
    redirect("/auth/signin");
  }

  const where: Record<string, unknown> = { workspaceId };
  if (status) where.status = status;

  const pageNum = parseInt(page || "1", 10);
  const limit = 20;

  const [postsRaw, total, socialAccounts, members] = await Promise.all([
    prisma.contentPost.findMany({
      where,
      include: {
        creator: { select: { id: true, name: true, email: true, image: true } },
        reviewer: { select: { id: true, name: true, email: true, image: true } },
        approvals: {
          include: { reviewer: { select: { id: true, name: true, email: true, image: true } } },
          orderBy: { createdAt: "desc" },
        },
        scheduledJobs: true,
        publishedPosts: true,
      },
      orderBy: { createdAt: "desc" },
      skip: (pageNum - 1) * limit,
      take: limit,
    }),
    prisma.contentPost.count({ where }),
    prisma.socialAccount.findMany({
      where: { workspaceId, status: "CONNECTED" },
      select: {
        id: true,
        platform: true,
        accountName: true,
      },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
    }),
  ]);

  const posts = postsRaw.map((p) => ({
    ...p,
    creatorId: p.creatorId,
    reviewerId: p.reviewerId,
    scheduledAt: p.scheduledAt?.toISOString() || null,
    publishedAt: p.publishedAt?.toISOString() || null,
    rejectedAt: p.rejectedAt?.toISOString() || null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    approvals: p.approvals.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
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
      <ContentList
        posts={posts}
        total={total}
        page={pageNum}
        limit={limit}
        status={status}
        socialAccounts={socialAccounts}
        members={members}
        userRole={member.role}
        currentUserId={session.user.id}
        workspaceId={workspaceId}
      />
    </DashboardLayout>
  );
}