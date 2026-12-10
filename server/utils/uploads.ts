import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

export function detectImageMagicBytes(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateAndSaveBase64Image(params: {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataBase64: string;
}): { imageURL: string; byteLength: number; detectedMime: string } {
  ensureUploadDir();
  const cleanBase64 = params.dataBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image must be non-empty and 4 MB or smaller.');
  }

  const detectedMime = detectImageMagicBytes(buffer);
  if (!detectedMime || detectedMime !== params.mimeType) {
    throw new Error('File contents do not match a valid JPEG, PNG, or WEBP image.');
  }

  const ext = MIME_TO_EXT[detectedMime];
  const fileName = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(UPLOAD_DIR, fileName);

  if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid upload target path.');
  }

  fs.writeFileSync(targetPath, buffer);
  return {
    imageURL: `/uploads/${fileName}`,
    byteLength: buffer.length,
    detectedMime,
  };
}

export function resolveLocalImageForAgent(imageURL: string): {
  mimeType: string;
  dataBase64: string;
} | null {
  if (!imageURL || !imageURL.startsWith('/')) return null;

  const allowedRoots = [
    UPLOAD_DIR,
    path.resolve(process.cwd(), 'src', 'assets', 'images'),
  ];

  const relativePath = imageURL.replace(/^\/+/, '');
  const candidatePath = imageURL.startsWith('/uploads/')
    ? path.resolve(UPLOAD_DIR, imageURL.slice('/uploads/'.length))
    : path.resolve(process.cwd(), relativePath);

  const isAllowed = allowedRoots.some((root) =>
    candidatePath.startsWith(root + path.sep)
  );
  if (!isAllowed || !fs.existsSync(candidatePath)) {
    return null;
  }

  const buffer = fs.readFileSync(candidatePath);
  const detectedMime = detectImageMagicBytes(buffer);
  if (!detectedMime) return null;

  return {
    mimeType: detectedMime,
    dataBase64: buffer.toString('base64'),
  };
}
