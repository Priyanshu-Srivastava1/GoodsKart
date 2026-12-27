import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

function scryptAsync(pw: string, salt: Buffer, len: number): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(pw, salt, len, (err, key) => (err ? reject(err) : resolve(key))));
}

/** scrypt password hash "scrypt$<salt>$<hash>". Pure Node, so nothing native to build on Windows. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored?.startsWith('scrypt$')) return false;
  const [, saltB64, hashB64] = stored.split('$');
  const expected = Buffer.from(hashB64 ?? '', 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64 ?? '', 'base64'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const hmac = (secret: string, v: string | Buffer) => createHmac('sha256', secret).update(v).digest('hex');
export const randomToken = (bytes = 48) => randomBytes(bytes).toString('base64url');

export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
