import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { validateAndSaveMediaFile, getMaxFileSize, ALLOWED_MEDIA_MIME_TYPES, MAX_FILES_PER_POST } from './media';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

vi.mock('fs/promises');
vi.mock('path');
vi.mock('crypto');

const mockFs = vi.mocked(fs);
const mockPath = vi.mocked(path);
const mockCrypto = vi.mocked(crypto);

function createMockFile(overrides: { type?: string; name?: string; size?: number; magicBytes?: Uint8Array } = {}): File {
  const type = overrides.type || 'image/jpeg';
  const name = overrides.name || 'test.jpg';
  const size = overrides.size ?? 1024;
  const magicBytes = overrides.magicBytes || new Uint8Array(size);
  const file = new File([magicBytes], name, { type });
  return file;
}

describe('media utilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.MAX_FILE_SIZE = '10485760';
    process.env.UPLOAD_DIR = './uploads';
    
    mockPath.join.mockImplementation((...args) => args.join('/'));
    mockPath.resolve.mockImplementation((...args) => args.join('/'));
    mockPath.extname.mockImplementation((filename) => {
      const idx = filename.lastIndexOf('.');
      return idx >= 0 ? filename.slice(idx) : '';
    });
    mockPath.basename.mockImplementation((filename) => filename.split('/').pop() || '');
    mockCrypto.randomUUID.mockReturnValue('test-uuid-1234');
    mockFs.writeFile = vi.fn().mockResolvedValue(undefined);
    mockFs.mkdir = vi.fn().mockResolvedValue(undefined);
  });

  afterEach(() => {
    delete process.env.MAX_FILE_SIZE;
    delete process.env.UPLOAD_DIR;
  });

  describe('getMaxFileSize', () => {
    it('returns default 10MB when env var not set', () => {
      delete process.env.MAX_FILE_SIZE;
      expect(getMaxFileSize()).toBe(10 * 1024 * 1024);
    });

    it('returns parsed value from env var', () => {
      process.env.MAX_FILE_SIZE = '5242880';
      expect(getMaxFileSize()).toBe(5 * 1024 * 1024);
    });

    it('returns default when env var is invalid', () => {
      process.env.MAX_FILE_SIZE = 'invalid';
      expect(getMaxFileSize()).toBe(10 * 1024 * 1024);
    });
  });

  describe('ALLOWED_MEDIA_MIME_TYPES', () => {
    it('contains expected mime types and extensions', () => {
      expect(ALLOWED_MEDIA_MIME_TYPES['image/jpeg']).toContain('.jpg');
      expect(ALLOWED_MEDIA_MIME_TYPES['image/jpeg']).toContain('.jpeg');
      expect(ALLOWED_MEDIA_MIME_TYPES['image/png']).toContain('.png');
      expect(ALLOWED_MEDIA_MIME_TYPES['image/gif']).toContain('.gif');
      expect(ALLOWED_MEDIA_MIME_TYPES['image/webp']).toContain('.webp');
      expect(ALLOWED_MEDIA_MIME_TYPES['video/mp4']).toContain('.mp4');
      expect(ALLOWED_MEDIA_MIME_TYPES['video/webm']).toContain('.webm');
    });
  });

  describe('MAX_FILES_PER_POST', () => {
    it('is set to 10', () => {
      expect(MAX_FILES_PER_POST).toBe(10);
    });
  });

  describe('validateAndSaveMediaFile', () => {
    it('throws error for empty file', async () => {
      const file = createMockFile({ size: 0 });
      await expect(validateAndSaveMediaFile(file, 'workspace1')).rejects.toThrow('is empty');
    });

    it('throws error for file exceeding max size', async () => {
      const file = createMockFile({ size: 20 * 1024 * 1024 });
      await expect(validateAndSaveMediaFile(file, 'workspace1')).rejects.toThrow('exceeds maximum size');
    });

    it('throws error for unsupported file type', async () => {
      const file = createMockFile({ type: 'application/pdf', name: 'test.pdf' });
      await expect(validateAndSaveMediaFile(file, 'workspace1')).rejects.toThrow('Unsupported file type');
    });

    it('throws error when extension does not match mime type', async () => {
      const file = createMockFile({ name: 'test.pdf', type: 'image/jpeg' });
      await expect(validateAndSaveMediaFile(file, 'workspace1')).rejects.toThrow('does not match MIME type');
    });

    it('throws error when magic bytes do not match', async () => {
      const file = createMockFile({ 
        type: 'image/png', 
        name: 'test.png',
        magicBytes: new Uint8Array([0x00, 0x00, 0x00, 0x00]),
      });
      
      await expect(validateAndSaveMediaFile(file, 'workspace1')).rejects.toThrow('content does not match declared type');
    });

    it('successfully validates and saves a valid JPEG file', async () => {
      const file = createMockFile({ 
        type: 'image/jpeg', 
        name: 'test.jpg',
        magicBytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
      });

      const result = await validateAndSaveMediaFile(file, 'workspace1');

      expect(result).toMatchObject({
        url: expect.stringContaining('/api/media/workspace1/'),
        type: 'image',
        size: file.size,
        filename: 'test.jpg',
        mimeType: 'image/jpeg',
      });
      expect(mockFs.mkdir).toHaveBeenCalled();
      expect(mockFs.writeFile).toHaveBeenCalled();
    });

    it('successfully validates and saves a valid PNG file', async () => {
      const file = createMockFile({ 
        type: 'image/png', 
        name: 'test.png',
        magicBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      });

      const result = await validateAndSaveMediaFile(file, 'workspace1');

      expect(result.type).toBe('image');
      expect(result.mimeType).toBe('image/png');
    });

    it('successfully validates and saves a valid MP4 file', async () => {
      const file = createMockFile({ 
        type: 'video/mp4', 
        name: 'test.mp4',
        magicBytes: new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]),
      });

      const result = await validateAndSaveMediaFile(file, 'workspace1');

      expect(result.type).toBe('video');
      expect(result.mimeType).toBe('video/mp4');
    });

    it('sanitizes workspace ID', async () => {
      const file = createMockFile({ 
        type: 'image/jpeg', 
        name: 'test.jpg',
        magicBytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
      });

      await validateAndSaveMediaFile(file, 'workspace/with..special\\chars');

      // First call: join upload base dir with sanitized workspace
      expect(mockPath.join).toHaveBeenCalledWith(
        expect.any(String),
        'workspacewithspecialchars'
      );
      // Second call: join targetDir with stored filename
      expect(mockPath.join).toHaveBeenCalledWith(
        expect.stringContaining('workspacewithspecialchars'),
        'test-uuid-1234.jpg'
      );
    });
  });
});