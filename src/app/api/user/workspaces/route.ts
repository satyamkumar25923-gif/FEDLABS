import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getUserWorkspaces } from "@/lib/auth-utils";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspaces = await getUserWorkspaces(session.user.id);
  const workspaceData = workspaces.map((wm) => ({
    id: wm.workspace.id,
    name: wm.workspace.name,
    slug: wm.workspace.slug,
    role: wm.role,
    ownerId: wm.workspace.ownerId,
  }));

  return NextResponse.json({ workspaces: workspaceData });
}