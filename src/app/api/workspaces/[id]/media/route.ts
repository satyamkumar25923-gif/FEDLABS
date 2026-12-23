import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { hasWorkspacePermission } from '@/lib/rbac';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { MAX_FILES_PER_POST, validateAndSaveMediaFile } from '@/lib/media';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = checkRateLimit(getClientKey(request, `upload:${session.user.id}`), {
      windowMs: 60 * 1000,
      maxRequests: 30,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many uploads. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const { id } = await params;
    const permCheck = await hasWorkspacePermission(id, session.user.id, 'uploadMedia');
    if (!permCheck.allowed) {
      return NextResponse.json({ error: 'Insufficient permissions to upload media' }, { status: 403 });
    }

    const formData = await request.formData();
    const files = formData.getAll('files').filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return NextResponse.json({ error: 'No files provided' }, { status: 400 });
    }
    if (files.length > MAX_FILES_PER_POST) {
      return NextResponse.json({ error: `Maximum ${MAX_FILES_PER_POST} files allowed` }, { status: 400 });
    }

    const saved = [];
    for (const file of files) {
      saved.push(await validateAndSaveMediaFile(file, id));
    }

    return NextResponse.json({ files: saved }, { status: 201 });
  } catch (error) {
    console.error('Media upload error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Upload failed' },
      { status: 400 }
    );
  }
}
