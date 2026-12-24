import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

export const ALLOWED_MEDIA_MIME_TYPES: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'video/mp4': ['.mp4'],
  'video/webm': ['.webm'],
};

export const MAX_FILES_PER_POST = 10;

export function getMaxFileSize(): number {
  const raw = Number(process.env.MAX_FILE_SIZE);
  return Number.isFinite(raw) && raw > 0 ? raw : 10 * 1024 * 1024; // 10MB default
}

export function getUploadBaseDir(): string {
  const configured = process.env.UPLOAD_DIR || './uploads';
  return path.resolve(process.cwd(), configured);
}

function hasValidMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  switch (mimeType) {
    case 'image/png':
      return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/gif':
      return buffer.subarray(0, 3).toString('ascii') === 'GIF';
    case 'image/webp':
      return buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'video/mp4':
      return buffer.length >= 8 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'video/webm':
      return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
    default:
      return false;
  }
}

export interface SavedMediaFile {
  url: string;
  type: 'image' | 'video';
  size: number;
  filename: string;
  mimeType: string;
}

export async function validateAndSaveMediaFile(
  file: File,
  workspaceId: string
): Promise<SavedMediaFile> {
  const maxSize = getMaxFileSize();
  if (file.size <= 0) {
    throw new Error(`File "${file.name}" is empty`);
  }
  if (file.size > maxSize) {
    throw new Error(`File "${file.name}" exceeds maximum size of ${Math.round(maxSize / (1024 * 1024))}MB`);
  }

  const allowedExts = ALLOWED_MEDIA_MIME_TYPES[file.type];
  if (!allowedExts) {
    throw new Error(`Unsupported file type "${file.type}" for "${file.name}"`);
  }

  const ext = path.extname(file.name).toLowerCase() || allowedExts[0];
  if (!allowedExts.includes(ext)) {
    throw new Error(`File extension "${ext}" does not match MIME type "${file.type}"`);
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (!hasValidMagicBytes(buffer, file.type)) {
    throw new Error(`File "${file.name}" content does not match declared type "${file.type}"`);
  }

  const safeWorkspace = workspaceId.replace(/[^a-zA-Z0-9_-]/g, '');
  const storedName = `${crypto.randomUUID()}${ext}`;
  const targetDir = path.join(getUploadBaseDir(), safeWorkspace);
  await fs.mkdir(targetDir, { recursive: true });

  const fullPath = path.join(targetDir, storedName);
  await fs.writeFile(fullPath, buffer);

  return {
    url: `/api/media/${safeWorkspace}/${storedName}`,
    type: file.type.startsWith('video/') ? 'video' : 'image',
    size: file.size,
    filename: path.basename(file.name).slice(0, 200),
    mimeType: file.type,
  };
}

export async function readMediaFile(
  workspaceId: string,
  filename: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeWorkspace = workspaceId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeFilename = path.basename(filename);
  if (!safeWorkspace || !safeFilename || safeFilename !== filename) {
    return null;
  }

  const fullPath = path.join(getUploadBaseDir(), safeWorkspace, safeFilename);
  try {
    const buffer = await fs.readFile(fullPath);
    const ext = path.extname(safeFilename).toLowerCase();
    const mimeEntry = Object.entries(ALLOWED_MEDIA_MIME_TYPES).find(([, exts]) =>
      exts.includes(ext)
    );
    return {
      buffer,
      mimeType: mimeEntry ? mimeEntry[0] : 'application/octet-stream',
    };
  } catch {
    return null;
  }
}
