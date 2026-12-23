import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getWorkspaceMember } from '@/lib/auth-utils';
import { readMediaFile } from '@/lib/media';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string; filename: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { workspaceId, filename } = await params;
  const member = await getWorkspaceMember(workspaceId, session.user.id);
  if (!member) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }

  const fileData = await readMediaFile(workspaceId, filename);
  if (!fileData) {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(fileData.buffer), {
    status: 200,
    headers: {
      'Content-Type': fileData.mimeType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
