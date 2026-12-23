import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMember } from "@/lib/auth-utils";
import DashboardLayout from "../DashboardLayout";
import { SettingsContent } from "./settings-content";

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
    title: workspace ? `Settings | ${workspace.name} | Unify` : "Settings | Unify",
  };
}

export default async function SettingsPage({ params }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const { workspaceId } = await params;

  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member) {
    redirect("/auth/signin");
  }

  const [socialAccountsRaw, membersRaw, workspace] = await Promise.all([
    prisma.socialAccount.findMany({
      where: { workspaceId },
      include: {
        owner: { select: { id: true, name: true, email: true, image: true } },
        permissions: {
          include: {
            user: { select: { id: true, name: true, email: true, image: true } },
          },
        },
      },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
    }),
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, name: true, slug: true, description: true, ownerId: true },
    }),
  ]);

  const socialAccounts = socialAccountsRaw.map((a) => ({
    ...a,
    tokenExpiresAt: a.tokenExpiresAt?.toISOString() || null,
    permissions: a.permissions.map((p) => ({
      ...p,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    })),
  }));

  const members = membersRaw.map((m) => ({
    ...m,
    permissions: typeof m.permissions === "string" ? JSON.parse(m.permissions) : m.permissions,
    joinedAt: m.joinedAt.toISOString(),
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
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
      <SettingsContent
        socialAccounts={socialAccounts}
        members={members}
        workspace={workspace!}
        userRole={member.role}
        currentUserId={session.user.id}
        workspaceId={workspaceId}
      />
    </DashboardLayout>
  );
}