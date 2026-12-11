/**
 * Creates (or updates) the operations admin account from ADMIN_EMAIL / ADMIN_PASSWORD.
 * This is a real database user with a scrypt-hashed password and the ADMIN role, not a hardcoded login.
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
  if (!email || password.length < 10) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) in apps/api/.env, then run the seed again.');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const passwordHash = await hashPassword(password);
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
