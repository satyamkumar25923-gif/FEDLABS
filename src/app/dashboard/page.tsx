import crypto from "crypto";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createActivityLog } from "@/lib/auth-utils";
import { DEFAULT_ROLE_PERMISSIONS, ensurePermissionCatalog } from "@/lib/rbac";
import { OnboardingClient } from "./onboarding-client";

async function createStarterWorkspace(userId: string, name?: string | null, email?: string | null) {
  await ensurePermissionCatalog();
  const baseLabel = name?.trim() || email?.split("@")[0] || "My";
  const wsName = `${baseLabel}'s Workspace`.slice(0, 100);
  const slugPrefix = baseLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const slug = `${slugPrefix || "workspace"}-${crypto.randomBytes(3).toString("hex")}`;

  const workspace = await prisma.workspace.create({
    data: {
      name: wsName,
      slug,
      ownerId: userId,
      members: {
        create: {
          userId,
          role: "ADMIN",
          permissions: "{}",
        },
      },
      roles: {
        create: [
          {
            name: "ADMIN",
            description: "Full workspace access",
            permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS.ADMIN),
            isSystem: true,
          },
          {
            name: "MARKETING_MANAGER",
            description: "Manage marketing campaigns and content",
            permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS.MARKETING_MANAGER),
            isSystem: true,
          },
          {
            name: "CONTENT_CREATOR",
            description: "Create and edit content",
            permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS.CONTENT_CREATOR),
            isSystem: true,
          },
          {
            name: "REVIEWER",
            description: "Review and approve content",
            permissions: JSON.stringify(DEFAULT_ROLE_PERMISSIONS.REVIEWER),
            isSystem: true,
          },
        ],
      },
    },
  });

  await createActivityLog({
    workspaceId: workspace.id,
    userId,
    type: "WORKSPACE_CREATED",
    action: `Created starter workspace "${wsName}"`,
    resourceType: "workspace",
    resourceId: workspace.id,
  });

  return workspace;
}

export default async function DashboardIndexPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/signin");
  }

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: session.user.id },
    orderBy: { joinedAt: "asc" },
    select: { workspaceId: true },
  });

  if (membership) {
    redirect(`/dashboard/${membership.workspaceId}`);
  }

  const pendingInvitations = session.user.email
    ? await prisma.workspaceInvitation.findMany({
        where: {
          email: session.user.email.toLowerCase(),
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
        include: {
          workspace: { select: { name: true } },
          sender: { select: { name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];

  if (pendingInvitations.length > 0) {
    return (
      <OnboardingClient
        userEmail={session.user.email}
        userName={session.user.name || null}
        pendingInvites={pendingInvitations.map((inv) => ({
          id: inv.id,
          token: inv.token,
          role: inv.role,
          workspaceName: inv.workspace.name,
          senderName: inv.sender.name || inv.sender.email,
          expiresAt: inv.expiresAt.toISOString(),
        }))}
      />
    );
  }

  // First-time user with no pending invitations: create a workspace automatically
  // so signing in with their real email drops them right into a working dashboard.
  const workspace = await createStarterWorkspace(
    session.user.id,
    session.user.name,
    session.user.email
  );
  redirect(`/dashboard/${workspace.id}`);
}
