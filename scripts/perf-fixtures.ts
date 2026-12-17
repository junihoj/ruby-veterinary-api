import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { PrismaClient } from '../src/generated/prisma/client';

const PERF_EMAIL =
  process.env.PERF_EMAIL ?? 'perf.load@ruby-veterinary.example.com';
const PERF_PASSWORD = process.env.PERF_PASSWORD ?? 'PerfLoadPass123!';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('perf fixtures must never run with NODE_ENV=production.');
  }
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });
  try {
    const role = await prisma.role.findUnique({ where: { code: 'client' } });
    if (!role)
      throw new Error(
        'Run pnpm db:seed before perf:seed (client role missing).',
      );
    const passwordHash = await argon2.hash(PERF_PASSWORD);
    const user = await prisma.user.upsert({
      where: { email: PERF_EMAIL },
      update: {
        kind: 'client',
        status: 'active',
        emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
        passwordHash,
        deletedAt: null,
      },
      create: {
        email: PERF_EMAIL,
        passwordHash,
        displayName: 'Perf Load Client',
        kind: 'client',
        status: 'active',
        emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id, grantedAt: new Date() },
    });
    await prisma.cart.updateMany({
      where: { userId: user.id, status: 'open' },
      data: { status: 'abandoned' },
    });
    console.log(
      `Perf fixture ready: ${PERF_EMAIL} (password via PERF_PASSWORD, default documented dev value).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
