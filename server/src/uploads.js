import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from './config.js';

export const UPLOAD_ROOT = path.join(config.dataDir, 'uploads');

// Detect the real image type from the file's first bytes (never trust the browser's mimetype).
export function sniffImage(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Multipart parser for the order form: field "order" (JSON) + up to N "photos". Limits come from settings. */
export function orderUpload({ maxPhotos, maxPhotoMb }) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { files: maxPhotos, fileSize: maxPhotoMb * 1024 * 1024, fields: 5, fieldSize: 64 * 1024, parts: maxPhotos + 5 },
  }).array('photos', maxPhotos);
}

/** Check every uploaded file is a real JPEG/PNG/WebP. Returns an error message or null. */
export function checkPhotos(files) {
  for (const f of files) if (!sniffImage(f.buffer)) return 'Photos must be JPG, PNG or WebP images';
  return null;
}

/** Save photos under data/uploads/<subdir>/ with random names; returns relative paths. */
export function savePhotos(files, subdir) {
  const dir = path.join(UPLOAD_ROOT, subdir);
  fs.mkdirSync(dir, { recursive: true });
  return files.map((f) => {
    const name = `${crypto.randomBytes(12).toString('hex')}.${sniffImage(f.buffer)}`;
    fs.writeFileSync(path.join(dir, name), f.buffer, { flag: 'wx' });
    return `uploads/${subdir}/${name}`;
  });
}

export function removeFiles(relPaths) {
  for (const p of relPaths) fs.rmSync(path.join(config.dataDir, p), { force: true });
}
