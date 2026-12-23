import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMember } from "@/lib/auth-utils";
import DashboardLayout from "../../DashboardLayout";
import { PostDetailContent } from "./post-detail-content";

interface PageProps {
  params: Promise<{ workspaceId: string; postId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { workspaceId, postId } = await params;
  const post = await prisma.contentPost.findUnique({
    where: { id: postId },
    select: { caption: true },
  });
  return {
    title: post ? `Post | ${post.caption.slice(0, 50)}... | Unify` : "Post | Unify",
  };
}

export default async function PostDetailPage({ params }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const { workspaceId, postId } = await params;

  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member) {
    redirect("/auth/signin");
  }

  const postRaw = await prisma.contentPost.findUnique({
    where: { id: postId },
    include: {
      creator: { select: { id: true, name: true, email: true, image: true } },
      reviewer: { select: { id: true, name: true, email: true, image: true } },
      approvals: {
        include: { reviewer: { select: { id: true, name: true, email: true, image: true } } },
        orderBy: { createdAt: "desc" },
      },
      comments: {
        include: { user: { select: { id: true, name: true, email: true, image: true } } },
        orderBy: { createdAt: "asc" },
      },
      scheduledJobs: {
        include: {
          socialAccount: {
            select: { id: true, platform: true, accountName: true, accountUsername: true },
          },
        },
      },
      publishedPosts: {
        include: {
          socialAccount: {
            select: { id: true, platform: true, accountName: true, accountUsername: true },
          },
        },
      },
    },
  });

  if (!postRaw || postRaw.workspaceId !== workspaceId) {
    redirect(`/dashboard/${workspaceId}/content`);
  }

  const post = {
    ...postRaw,
    creatorId: postRaw.creatorId,
    reviewerId: postRaw.reviewerId,
    scheduledAt: postRaw.scheduledAt?.toISOString() || null,
    publishedAt: postRaw.publishedAt?.toISOString() || null,
    rejectedAt: postRaw.rejectedAt?.toISOString() || null,
    createdAt: postRaw.createdAt.toISOString(),
    updatedAt: postRaw.updatedAt.toISOString(),
    approvals: postRaw.approvals.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
    comments: postRaw.comments.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    scheduledJobs: postRaw.scheduledJobs.map((j) => ({ ...j, scheduledAt: j.scheduledAt.toISOString() })),
  };

  if (!post || post.workspaceId !== workspaceId) {
    redirect(`/dashboard/${workspaceId}/content`);
  }

  const socialAccounts = await prisma.socialAccount.findMany({
    where: { workspaceId, status: "CONNECTED" },
    select: {
      id: true,
      platform: true,
      accountName: true,
    },
  });

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    include: { user: { select: { id: true, name: true, email: true, image: true } } },
  });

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
      <PostDetailContent
        post={post}
        socialAccounts={socialAccounts}
        members={members}
        userRole={member.role}
        currentUserId={session.user.id}
        workspaceId={workspaceId}
      />
    </DashboardLayout>
  );
}