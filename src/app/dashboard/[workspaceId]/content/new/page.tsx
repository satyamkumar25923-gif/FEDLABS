import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMember } from "@/lib/auth-utils";
import DashboardLayout from "../../DashboardLayout";
import { CreatePostContent } from "./create-post-content";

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
    title: workspace ? `New Post | ${workspace.name} | Unify` : "New Post | Unify",
  };
}

export default async function NewPostPage({ params }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const { workspaceId } = await params;

  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member) {
    redirect("/auth/signin");
  }

  if (!["ADMIN", "MARKETING_MANAGER", "CONTENT_CREATOR"].includes(member.role)) {
    redirect(`/dashboard/${workspaceId}/content`);
  }

  const [socialAccounts, members] = await Promise.all([
    prisma.socialAccount.findMany({
      where: { workspaceId, status: "CONNECTED" },
      select: {
        id: true,
        platform: true,
        accountName: true,
        accountUsername: true,
      },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
    }),
  ]);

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
      <CreatePostContent
        socialAccounts={socialAccounts}
        members={members}
        userRole={member.role}
        currentUserId={session.user.id}
        workspaceId={workspaceId}
      />
    </DashboardLayout>
  );
}