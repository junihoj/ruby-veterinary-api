import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { PrismaClient } from '../src/generated/prisma/client';

const PERF_EMAIL =
  process.env.PERF_EMAIL ?? 'perf.load@ruby-veterinary.example.com';
const PERF_CHECKOUT_EMAIL =
  process.env.PERF_CHECKOUT_EMAIL ??
  'perf.checkout@ruby-veterinary.example.com';
const PERF_PASSWORD = process.env.PERF_PASSWORD ?? 'PerfLoadPass123!';
const PERF_PRODUCT_SLUG = process.env.PERF_PRODUCT_SLUG ?? 'perf-smoke-product';
const PERF_VARIANT_SKU = process.env.PERF_PRODUCT_SKU ?? 'SKU-PERF-SMOKE';
const PERF_STOCK_QUANTITY = Number(process.env.PERF_STOCK_QUANTITY ?? '100000');
const PERF_CURRENCY = process.env.CLINIC_CURRENCY ?? 'NGN';

async function upsertPerfClient(
  prisma: PrismaClient,
  roleId: string,
  email: string,
  passwordHash: string,
  displayName: string,
): Promise<void> {
  const user = await prisma.user.upsert({
    where: { email },
    update: {
      kind: 'client',
      status: 'active',
      emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
      passwordHash,
      deletedAt: null,
      displayName,
    },
    create: {
      email,
      passwordHash,
      displayName,
      kind: 'client',
      status: 'active',
      emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId } },
    update: {},
    create: { userId: user.id, roleId, grantedAt: new Date() },
  });
  await prisma.cart.updateMany({
    where: { userId: user.id, status: 'open' },
    data: { status: 'abandoned' },
  });
}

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
    // Own category so the perf fixture never appears in seeded catalog filters
    // asserted by the functional suites.
    const category = await prisma.productCategory.upsert({
      where: { slug: 'perf-smoke' },
      update: {
        name: 'Perf Smoke',
        description: 'Dedicated non-production performance fixture category.',
      },
      create: {
        slug: 'perf-smoke',
        name: 'Perf Smoke',
        description: 'Dedicated non-production performance fixture category.',
      },
    });

    const passwordHash = await argon2.hash(PERF_PASSWORD);
    await upsertPerfClient(
      prisma,
      role.id,
      PERF_EMAIL,
      passwordHash,
      'Perf Load Client',
    );
    await upsertPerfClient(
      prisma,
      role.id,
      PERF_CHECKOUT_EMAIL,
      passwordHash,
      'Perf Checkout Client',
    );

    // Dedicated non-production checkout fixture: non-Rx, physical, always in
    // stock, reset on every seed so repeated smoke runs never drain seeded
    // catalog variants or trip stock reservations.
    const product = await prisma.product.upsert({
      where: { slug: PERF_PRODUCT_SLUG },
      update: {
        categoryId: category.id,
        name: 'Perf Smoke Order Item',
        summary: 'Dedicated non-production fixture product for checkout smoke.',
        descriptionMd:
          'Provisioned by pnpm perf:seed for non-production performance checks.',
        productType: 'simple',
        isVirtual: false,
        isDownloadable: false,
        requiresPrescription: false,
        requiresPetClaim: false,
        published: true,
        catalogStatus: 'published',
        publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        archivedAt: null,
      },
      create: {
        slug: PERF_PRODUCT_SLUG,
        categoryId: category.id,
        name: 'Perf Smoke Order Item',
        summary: 'Dedicated non-production fixture product for checkout smoke.',
        descriptionMd:
          'Provisioned by pnpm perf:seed for non-production performance checks.',
        productType: 'simple',
        isVirtual: false,
        isDownloadable: false,
        requiresPrescription: false,
        requiresPetClaim: false,
        published: true,
        catalogStatus: 'published',
        publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });

    await prisma.productVariant.upsert({
      where: { sku: PERF_VARIANT_SKU },
      update: {
        productId: product.id,
        name: 'Perf smoke unit',
        price: 10,
        currency: PERF_CURRENCY,
        stockQuantity: PERF_STOCK_QUANTITY,
        stockReserved: 0,
        isDefault: true,
        active: true,
        weightGrams: 100,
      },
      create: {
        productId: product.id,
        name: 'Perf smoke unit',
        sku: PERF_VARIANT_SKU,
        price: 10,
        currency: PERF_CURRENCY,
        stockQuantity: PERF_STOCK_QUANTITY,
        stockReserved: 0,
        isDefault: true,
        active: true,
        weightGrams: 100,
      },
    });

    console.log(
      `Perf fixtures ready: ${PERF_EMAIL}, ${PERF_CHECKOUT_EMAIL} (password via PERF_PASSWORD, default documented dev value); product ${PERF_PRODUCT_SLUG} variant ${PERF_VARIANT_SKU} stock ${PERF_STOCK_QUANTITY}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
