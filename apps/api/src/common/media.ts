import { config } from '../config/config';
import { hmac, safeEqualHex } from './crypto';

/**
 * Signed media URLs for truck and goods photos.
 * <Image> on React Native web cannot send an Authorization header, so photos are served from
 * /media/<key>?e=<expiry>&s=<signature>. URLs expire; the expiry is rounded to the hour so a URL
 * stays the same (and cacheable) for an hour.
 */
const HOUR = 3600;
const secret = () => hmac(config.jwt.accessSecret, 'goodskart-media-v1');

export function mediaPath(key: string | null | undefined): string | null {
  if (!key) return null;
  const exp = (Math.ceil(Date.now() / 1000 / HOUR) + 6) * HOUR;
  return `/media/${encodeURIComponent(key)}?e=${exp}&s=${hmac(secret(), `${key}:${exp}`)}`;
}

export function verifyMedia(key: string, exp: string, sig: string): boolean {
  const e = Number(exp);
  if (!Number.isFinite(e) || e * 1000 < Date.now() || !/^[0-9a-f]{64}$/.test(sig)) return false;
  return safeEqualHex(hmac(secret(), `${key}:${e}`), sig);
}

export const IMAGE_TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/webp': { ext: 'webp', magic: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
};
export const MIME_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export const safeFileName = (name: string, ext: string) => name.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || `photo.${ext}`;
