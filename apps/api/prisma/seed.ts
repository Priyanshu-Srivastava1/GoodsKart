/**
 * Creates (or updates) the operations admin account from ADMIN_EMAIL / ADMIN_PASSWORD.
 * This is a real database user with a scrypt-hashed password and the ADMIN role, not a hardcoded login.
 * With ADMIN_GOOGLE_EMAIL set the owner can sign in with Google, so a missing or short password does not stop a
 * deploy: it is never applied, and the password saved before (if any) stays.
 *
 *   npm run db:seed -w @goodskart/api
 */
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { hashPassword } from '../src/common/crypto';

if (existsSync('.env')) process.loadEnvFile('.env');

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email) throw new Error('ADMIN_EMAIL is empty. Set it in apps/api/.env (or on the host), then run the seed again.');
  const goodPassword = password.length >= 10;
  if (!goodPassword && !process.env.ADMIN_GOOGLE_EMAIL?.trim()) {
    throw new Error('ADMIN_PASSWORD needs 10+ characters. Set it in apps/api/.env (or on the host), then run the seed again.');
  }
  if (!goodPassword) console.warn('ADMIN_PASSWORD is shorter than 10 characters, so it was NOT applied. Google sign-in still works.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const passwordHash = goodPassword ? await hashPassword(password) : undefined;
    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash, status: 'ACTIVE' },
      create: { email, name: process.env.ADMIN_NAME ?? 'Operations Admin', passwordHash },
    });
    await prisma.userRole.upsert({
      where: { userId_role: { userId: user.id, role: 'ADMIN' } },
      update: {},
      create: { userId: user.id, role: 'ADMIN' },
    });
    console.log(`Admin ready: ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
