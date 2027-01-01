import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createApp } from '../src/app.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { PrefixedId } from '../src/shared/kernel/domain/prefixed-id';
import type { ErrorEnvelope } from '../src/shared/cross-cutting/envelope';
import type { AuthTokensDto } from '../src/modules/identity/application/dto/auth-response.dto';
import type {
  AdminProductCategoryDto,
  AdminProductDetailDto,
  OrderDto,
  PublishProductDto,
  ProductCategoryTreeNodeDto,
  ProductDetailDto,
  ProductMediaDto,
  ProductVariantDto,
  StockMovementDto,
} from '../src/modules/commerce/application/dto/commerce.responses.dto';
import { signProviderPayload } from '../src/modules/commerce/infrastructure/payment/provider-signature';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
  VETERINARIAN_EMAIL,
  VETERINARIAN_PASSWORD,
} from '../prisma/seed-credentials';

interface Envelope<T> {
  data: T;
  meta: { requestId: string; timestamp: string };
}
interface PagedEnvelope<T> {
  data: T[];
  meta: {
    requestId: string;
    timestamp: string;
    pagination: { limit: number; cursor: string | null; hasMore: boolean };
  };
}

jest.setTimeout(180_000);

/**
 * M12 catalog onboarding e2e: every shape is created through the admin API
 * only, media is uploaded via the presigned flow, the sellability checklist
 * gates publishing, and the resulting product can be carted/quoted/checked out.
 */
describe('Catalog onboarding (M12 e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000)}`;

  let staffToken = '';
  let vetToken = '';
  let clientToken = '';
  const clientEmail = `m12-catalog-${runId}@example.com`;
  const password = 'catalog-password-123';

  const server = () => request(app.getHttpServer());
  const auth = (token?: string) =>
    token ? { Authorization: `Bearer ${token}` } : {};
  const get = (path: string, token?: string) =>
    server().get(`/api/v1${path}`).set(auth(token));
  const post = (path: string, token?: string) =>
    server().post(`/api/v1${path}`).set(auth(token));
  const patch = (path: string, token?: string) =>
    server().patch(`/api/v1${path}`).set(auth(token));
  const put = (path: string, token?: string) =>
    server().put(`/api/v1${path}`).set(auth(token));
  const del = (path: string, token?: string) =>
    server().delete(`/api/v1${path}`).set(auth(token));

  const createCategory = async (name: string, parentId?: string) => {
    const res = await post('/admin/product-categories', staffToken)
      .send({
        name,
        slug: `${name}-${runId}`,
        ...(parentId ? { parentId } : {}),
      })
      .expect(201);
    return (res.body as Envelope<AdminProductCategoryDto>).data;
  };

  const createProduct = async (body: Record<string, unknown>) => {
    const res = await post('/admin/products', staffToken)
      .send({ ...body, slug: `${String(body.slug)}-${runId}` })
      .expect(201);
    return (res.body as Envelope<ProductDetailDto>).data;
  };

  const createVariant = async (
    productId: string,
    body: Record<string, unknown>,
  ) => {
    const res = await post(`/admin/products/${productId}/variants`, staffToken)
      .send(body)
      .expect(201);
    return (res.body as Envelope<ProductVariantDto>).data;
  };

  const uploadMedia = async (productId: string, altText: string) => {
    const presign = await post('/admin/media/presign', staffToken)
      .send({ fileName: 'photo.png', mimeType: 'image/png', byteSize: 100 })
      .expect(201);
    const upload = (
      presign.body as Envelope<{
        objectKey: string;
        uploadUrl: string;
        expiresIn: number;
      }>
    ).data;
    const putRes = await fetch(upload.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: Buffer.from('fake-png-bytes'),
    });
    expect(putRes.ok).toBe(true);
    const res = await post(`/admin/products/${productId}/media`, staffToken)
      .send({
        objectKey: upload.objectKey,
        mimeType: 'image/png',
        byteSize: 100,
        altText,
        isPrimary: true,
      })
      .expect(201);
    return (res.body as Envelope<ProductMediaDto>).data;
  };

  const publish = async (productId: string) => {
    const res = await post(`/admin/products/${productId}/publish`, staffToken)
      .send({})
      .expect(200);
    return (res.body as Envelope<PublishProductDto>).data;
  };

  const ensureCart = async () => {
    await post('/cart', clientToken).expect(200);
  };

  beforeAll(async () => {
    app = (await createApp()) as INestApplication<App>;
    prisma = app.get(PrismaService);

    const staffLogin = await post('/auth/login')
      .send({
        email: CATALOG_MANAGER_EMAIL,
        password: CATALOG_MANAGER_PASSWORD,
      })
      .expect(200);
    staffToken = (staffLogin.body as Envelope<AuthTokensDto>).data.tokens
      .accessToken;
    const vetLogin = await post('/auth/login')
      .send({ email: VETERINARIAN_EMAIL, password: VETERINARIAN_PASSWORD })
      .expect(200);
    vetToken = (vetLogin.body as Envelope<AuthTokensDto>).data.tokens
      .accessToken;
    await post('/auth/register')
      .send({ email: clientEmail, password })
      .expect(201);
    const clientLogin = await post('/auth/login')
      .send({ email: clientEmail, password })
      .expect(200);
    clientToken = (clientLogin.body as Envelope<AuthTokensDto>).data.tokens
      .accessToken;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates category hierarchy and rejects cycles', async () => {
    const root = await createCategory(`root${runId}`);
    const child = await createCategory(`child${runId}`, root.id);
    expect(root.id).toMatch(/^pcat_[0-9a-f-]{36}$/);
    expect(child.id).toMatch(/^pcat_[0-9a-f-]{36}$/);
    expect(child.parentId).toBe(root.id);

    const adminList = await get('/admin/product-categories', staffToken).expect(
      200,
    );
    const adminCategories = (
      adminList.body as Envelope<AdminProductCategoryDto[]>
    ).data;
    expect(adminCategories.some((category) => category.id === root.id)).toBe(
      true,
    );
    const publicList = await get('/product-categories').expect(200);
    const publicCategories = (
      publicList.body as Envelope<ProductCategoryTreeNodeDto[]>
    ).data;
    expect(publicCategories.length).toBeGreaterThan(0);
    for (const category of publicCategories) {
      expect(category.id).toMatch(/^pcat_[0-9a-f-]{36}$/);
    }

    const cycle = await patch(
      `/admin/product-categories/${root.id}`,
      staffToken,
    )
      .send({ parentId: child.id })
      .expect(422);
    expect((cycle.body as ErrorEnvelope).error.code).toBe('CATEGORY_CYCLE');
  });

  it('rejects published in create/update and keeps status transitions permission-gated', async () => {
    const category = await createCategory(`hardening-cat${runId}`);
    const createRejected = await post('/admin/products', staffToken)
      .send({
        name: `Hardening rejected ${runId}`,
        slug: `hardening-rejected-${runId}`,
        categoryId: category.id,
        productType: 'simple',
        published: true,
      })
      .expect(400);
    expect((createRejected.body as ErrorEnvelope).error.code).toBe(
      'VALIDATION_FAILED',
    );

    const product = await createProduct({
      name: `Hardening ${runId}`,
      categoryId: category.id,
      productType: 'simple',
      slug: `hardening-${runId}`,
    });
    expect(product.published).toBe(false);
    expect(product.category.id).toBe(category.id);
    const detail = await get(
      `/admin/products/${product.id}`,
      staffToken,
    ).expect(200);
    expect(
      (detail.body as Envelope<AdminProductDetailDto>).data.catalogStatus,
    ).toBe('draft');

    const updateRejected = await patch(
      `/admin/products/${product.id}`,
      staffToken,
    )
      .send({ published: true })
      .expect(400);
    expect((updateRejected.body as ErrorEnvelope).error.code).toBe(
      'VALIDATION_FAILED',
    );

    const vetForbidden = await post(
      `/admin/products/${product.id}/publish`,
      vetToken,
    )
      .send({})
      .expect(403);
    expect((vetForbidden.body as ErrorEnvelope).error.code).toBe('STAFF_ONLY');
    await post(`/admin/products/${product.id}/archive`, vetToken)
      .send({})
      .expect(403);
    await post(`/admin/products/${product.id}/restore`, vetToken)
      .send({})
      .expect(403);
  });

  it('creates, media-enables, publishes, and sells a simple product', async () => {
    const category = await createCategory(`simple-cat${runId}`);
    const product = await createProduct({
      name: `Simple ${runId}`,
      categoryId: category.id,
      productType: 'simple',
      slug: `simple-${runId}`,
    });

    const variant = await createVariant(product.id, {
      name: 'Default',
      sku: `SKU-M12-S-${runId}`,
      price: '25.00',
      stockQuantity: 10,
      isDefault: true,
    });
    expect(variant.sku).toBe(`SKU-M12-S-${runId}`);

    const media = await uploadMedia(product.id, 'A simple product');
    expect(media.altText).toBe('A simple product');

    const published = await publish(product.id);
    expect(published.product.catalogStatus).toBe('published');

    const publicDetail = await get(`/products/${product.slug}`).expect(200);
    const detail = (publicDetail.body as Envelope<ProductDetailDto>).data;
    expect(detail.variants).toHaveLength(1);
    expect(detail.media?.[0]?.altText).toBe('A simple product');

    await ensureCart();
    await post('/cart/items', clientToken)
      .send({ variantId: variant.id, quantity: 1 })
      .expect(201);
    const quote = await post('/checkout/quote', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(200);
    expect(
      (quote.body as Envelope<{ grandTotal: string }>).data.grandTotal,
    ).toBe('26.88');
    await post('/checkout', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(201);
  });

  it('blocks publishing without media and reports blockers', async () => {
    const category = await createCategory(`blocked-cat${runId}`);
    const product = await createProduct({
      name: `Blocked ${runId}`,
      categoryId: category.id,
      productType: 'simple',
      slug: `blocked-${runId}`,
    });
    await createVariant(product.id, {
      name: 'Default',
      sku: `SKU-M12-B-${runId}`,
      price: '10.00',
      stockQuantity: 1,
      isDefault: true,
    });
    const res = await post(`/admin/products/${product.id}/publish`, staffToken)
      .send({})
      .expect(422);
    const error = (res.body as ErrorEnvelope).error;
    expect(error.code).toBe('PRODUCT_NOT_SELLABLE');
    expect(
      (error.details as Array<{ code: string }>).map((item) => item.code),
    ).toContain('MEDIA_REQUIRED');
  });

  it('rejects duplicate SKUs and duplicate option combinations', async () => {
    const category = await createCategory(`variable-cat${runId}`);
    const product = await createProduct({
      name: `Variable ${runId}`,
      categoryId: category.id,
      productType: 'variable',
      slug: `variable-${runId}`,
    });
    const options = await put(
      `/admin/products/${product.id}/options`,
      staffToken,
    )
      .send({
        options: [
          {
            name: 'Size',
            values: [{ value: 'Small' }, { value: 'Large' }],
          },
        ],
      })
      .expect(200);
    const optionValues =
      (options.body as Envelope<ProductDetailDto>).data.options?.[0]?.values ??
      [];
    expect(optionValues).toHaveLength(2);

    const first = await createVariant(product.id, {
      name: 'Small',
      sku: `SKU-M12-V1-${runId}`,
      price: '12.00',
      stockQuantity: 5,
      isDefault: true,
      optionValueIds: [optionValues[0].id],
    });
    expect(first.id).toBeTruthy();

    const duplicate = await post(
      `/admin/products/${product.id}/variants`,
      staffToken,
    )
      .send({
        name: 'Small duplicate',
        sku: `SKU-M12-V2-${runId}`,
        price: '12.00',
        optionValueIds: [optionValues[0].id],
      })
      .expect(422);
    expect((duplicate.body as ErrorEnvelope).error.code).toBe(
      'VARIANT_COMBINATION_EXISTS',
    );

    const duplicateSku = await post(
      `/admin/products/${product.id}/variants`,
      staffToken,
    )
      .send({
        name: 'Duplicate SKU',
        sku: `SKU-M12-V1-${runId}`,
        price: '12.00',
        optionValueIds: [optionValues[1].id],
      })
      .expect(409);
    expect((duplicateSku.body as ErrorEnvelope).error.code).toBe(
      'SKU_ALREADY_EXISTS',
    );
  });

  it('tracks stock adjustments in an append-only ledger', async () => {
    const category = await createCategory(`stock-cat${runId}`);
    const product = await createProduct({
      name: `Stock ${runId}`,
      categoryId: category.id,
      productType: 'simple',
      slug: `stock-${runId}`,
    });
    const variant = await createVariant(product.id, {
      name: 'Default',
      sku: `SKU-M12-ST-${runId}`,
      price: '5.00',
      stockQuantity: 10,
      isDefault: true,
    });

    await post(`/admin/variants/${variant.id}/stock-adjustments`, staffToken)
      .send({ mode: 'delta', quantity: 5, reasonCode: 'restock' })
      .expect(201);
    await post(`/admin/variants/${variant.id}/stock-adjustments`, staffToken)
      .send({ mode: 'absolute', quantity: 20, reasonCode: 'adjustment' })
      .expect(201);

    await Promise.all(
      Array.from({ length: 5 }, () =>
        post(`/admin/variants/${variant.id}/stock-adjustments`, staffToken)
          .send({ mode: 'delta', quantity: 1, reasonCode: 'restock' })
          .expect(201),
      ),
    );

    const current = await prisma.productVariant.findUniqueOrThrow({
      where: { id: PrefixedId.tryAnyToUuid(variant.id) as string },
    });
    expect(current.stockQuantity).toBe(25);
    const ledger = await prisma.stockMovement.findMany({
      where: { variantId: current.id },
    });
    expect(ledger.reduce((sum, row) => sum + row.delta, 0)).toBe(25);

    const list = await get(
      `/admin/variants/${variant.id}/stock-movements`,
      staffToken,
    ).expect(200);
    expect(
      (list.body as PagedEnvelope<StockMovementDto>).data.length,
    ).toBeGreaterThan(0);

    await expect(
      prisma.$executeRaw`UPDATE commerce.stock_movements SET delta = 0 WHERE variant_id = ${current.id}::uuid`,
    ).rejects.toThrow();
  });

  it('unpublishes without deleting cart lines and checkout refuses them', async () => {
    const category = await createCategory(`unpublish-cat${runId}`);
    const product = await createProduct({
      name: `Unpublish ${runId}`,
      categoryId: category.id,
      productType: 'simple',
      slug: `unpublish-${runId}`,
    });
    const variant = await createVariant(product.id, {
      name: 'Default',
      sku: `SKU-M12-U-${runId}`,
      price: '9.00',
      stockQuantity: 3,
      isDefault: true,
    });
    await uploadMedia(product.id, 'Unpublish image');
    await publish(product.id);

    await ensureCart();
    await post('/cart/items', clientToken)
      .send({ variantId: variant.id, quantity: 1 })
      .expect(201);
    await post(`/admin/products/${product.id}/unpublish`, staffToken).expect(
      200,
    );

    const quote = await post('/checkout/quote', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(200);
    const blockers = (
      quote.body as Envelope<{ checkoutBlockers: Array<{ code: string }> }>
    ).data.checkoutBlockers;
    expect(blockers.map((b) => b.code)).toContain('ITEM_UNAVAILABLE');

    const checkout = await post('/checkout', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(409);
    expect((checkout.body as ErrorEnvelope).error.code).toBe(
      'ITEM_UNAVAILABLE',
    );
  });

  it('publishes a variable product and sells a chosen combination', async () => {
    const category = await createCategory(`varfull-cat${runId}`);
    const product = await createProduct({
      name: `Variable full ${runId}`,
      categoryId: category.id,
      productType: 'variable',
      slug: `varfull-${runId}`,
    });
    const options = await put(
      `/admin/products/${product.id}/options`,
      staffToken,
    )
      .send({
        options: [
          { name: 'Size', values: [{ value: 'Small' }, { value: 'Large' }] },
          { name: 'Flavour', values: [{ value: 'Chicken' }] },
        ],
      })
      .expect(200);
    const sizeValues =
      (options.body as Envelope<ProductDetailDto>).data.options?.[0]?.values ??
      [];
    const flavourValues =
      (options.body as Envelope<ProductDetailDto>).data.options?.[1]?.values ??
      [];

    const small = await createVariant(product.id, {
      name: 'Small chicken',
      sku: `SKU-M12-VF1-${runId}`,
      price: '15.00',
      stockQuantity: 4,
      isDefault: true,
      optionValueIds: [sizeValues[0].id, flavourValues[0].id],
    });
    await createVariant(product.id, {
      name: 'Large chicken',
      sku: `SKU-M12-VF2-${runId}`,
      price: '22.00',
      stockQuantity: 4,
      optionValueIds: [sizeValues[1].id, flavourValues[0].id],
    });
    await uploadMedia(product.id, 'Variable product');
    await publish(product.id);

    await del('/cart', clientToken).expect(204);
    await ensureCart();
    await post('/cart/items', clientToken)
      .send({ variantId: small.id, quantity: 1 })
      .expect(201);
    const quote = await post('/checkout/quote', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(200);
    expect(
      (quote.body as Envelope<{ lines: Array<{ unitPrice: string }> }>).data
        .lines[0].unitPrice,
    ).toBe('15.00');
    await post('/checkout', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(201);
  });

  it('publishes a grouped product and sells through a member', async () => {
    const memberCategory = await createCategory(`grouped-member-cat${runId}`);
    const member = await createProduct({
      name: `Grouped member ${runId}`,
      categoryId: memberCategory.id,
      productType: 'simple',
      slug: `grouped-member-${runId}`,
    });
    const memberVariant = await createVariant(member.id, {
      name: 'Default',
      sku: `SKU-M12-GM-${runId}`,
      price: '8.00',
      stockQuantity: 5,
      isDefault: true,
    });
    await uploadMedia(member.id, 'Grouped member image');
    await publish(member.id);

    const groupedCategory = await createCategory(`grouped-cat${runId}`);
    const grouped = await createProduct({
      name: `Grouped ${runId}`,
      categoryId: groupedCategory.id,
      productType: 'grouped',
      slug: `grouped-${runId}`,
    });
    await put(`/admin/products/${grouped.id}/members`, staffToken)
      .send({ members: [{ productId: member.id, defaultQuantity: 2 }] })
      .expect(200);
    await uploadMedia(grouped.id, 'Grouped image');
    await publish(grouped.id);

    await del('/cart', clientToken).expect(204);
    await ensureCart();
    await post('/cart/items', clientToken)
      .send({ variantId: memberVariant.id, quantity: 2 })
      .expect(201);
    await post('/checkout/quote', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(200);
    await post('/checkout', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(201);
  });

  it('publishes an external product as outbound-only', async () => {
    const category = await createCategory(`external-cat${runId}`);
    const external = await createProduct({
      name: `External ${runId}`,
      categoryId: category.id,
      productType: 'external',
      slug: `external-${runId}`,
      externalUrl: 'https://partner.example.com/product',
      buttonText: 'Buy from partner',
    });
    await publish(external.id);
    const detail = await get(`/products/${external.slug}`).expect(200);
    const data = (detail.body as Envelope<ProductDetailDto>).data;
    expect(data.externalUrl).toBe('https://partner.example.com/product');
    expect(data.purchasable).toBe(false);

    const add = await post('/cart/items', clientToken)
      .send({
        variantId: 'var_00000000-0000-4000-8000-000000000000',
        quantity: 1,
      })
      .expect(400);
    expect((add.body as ErrorEnvelope).error.code).toBe('VALIDATION_FAILED');
  });

  it('publishes a virtual product and checks out digitally', async () => {
    const category = await createCategory(`virtual-cat${runId}`);
    const product = await createProduct({
      name: `Virtual ${runId}`,
      categoryId: category.id,
      productType: 'simple',
      isVirtual: true,
      slug: `virtual-${runId}`,
    });
    const variant = await createVariant(product.id, {
      name: 'Teleconsult',
      sku: `SKU-M12-VT-${runId}`,
      price: '30.00',
      stockQuantity: 100,
      isDefault: true,
    });
    await uploadMedia(product.id, 'Virtual product');
    await publish(product.id);

    await del('/cart', clientToken).expect(204);
    await ensureCart();
    await post('/cart/items', clientToken)
      .send({ variantId: variant.id, quantity: 1 })
      .expect(201);
    const quote = await post('/checkout/quote', clientToken)
      .send({ fulfilmentMethod: 'digital' })
      .expect(200);
    expect(
      (quote.body as Envelope<{ shippingTotal: string }>).data.shippingTotal,
    ).toBe('0.00');
    await post('/checkout', clientToken)
      .send({ fulfilmentMethod: 'digital' })
      .expect(201);
  });

  it('publishes a downloadable product, sells it, and issues a grant', async () => {
    const category = await createCategory(`download-cat${runId}`);
    const product = await createProduct({
      name: `Downloadable ${runId}`,
      categoryId: category.id,
      productType: 'simple',
      isDownloadable: true,
      slug: `downloadable-${runId}`,
    });
    await createVariant(product.id, {
      name: 'Guide',
      sku: `SKU-M12-DL-${runId}`,
      price: '6.00',
      stockQuantity: 100,
      isDefault: true,
    });
    await uploadMedia(product.id, 'Downloadable product');
    await post(`/admin/products/${product.id}/download-files`, staffToken)
      .send({
        fileName: 'guide.pdf',
        fileSizeBytes: 1000,
        mimeType: 'application/pdf',
      })
      .expect(201);
    await publish(product.id);

    await del('/cart', clientToken).expect(204);
    await ensureCart();
    const publicDetail = await get(`/products/${product.slug}`).expect(200);
    const variantId = (publicDetail.body as Envelope<ProductDetailDto>).data
      .variants[0].id;
    await post('/cart/items', clientToken)
      .send({ variantId, quantity: 1 })
      .expect(201);
    const checkout = await post('/checkout', clientToken)
      .send({ fulfilmentMethod: 'digital' })
      .expect(201);
    const order = (checkout.body as Envelope<OrderDto>).data;
    const paymentRef = order.payment?.gatewayPaymentRef as string;

    const raw = JSON.stringify({
      id: `evt_${runId}-download`,
      type: 'payment_intent.succeeded',
      data: { payment_ref: paymentRef },
    });
    await server()
      .post('/api/v1/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set(
        'X-Provider-Signature',
        signProviderPayload(
          Buffer.from(raw, 'utf8'),
          process.env.PAYMENT_WEBHOOK_SECRET ??
            'dev-payment-webhook-secret-change-me',
        ),
      )
      .send(raw)
      .expect(200);

    const paid = await get(`/orders/${order.id}`, clientToken).expect(200);
    const paidOrder = (paid.body as Envelope<OrderDto>).data;
    expect(paidOrder.status).toBe('fulfilled');
    expect(paidOrder.downloads.length).toBe(1);
  });

  it('publishes a composite product and sells a configured box', async () => {
    const componentCategory = await createCategory(`component-cat${runId}`);
    const component = await createProduct({
      name: `Component ${runId}`,
      categoryId: componentCategory.id,
      productType: 'simple',
      slug: `component-${runId}`,
    });
    const componentVariant = await createVariant(component.id, {
      name: 'Default',
      sku: `SKU-M12-CMP-${runId}`,
      price: '4.00',
      stockQuantity: 10,
      isDefault: true,
    });
    await uploadMedia(component.id, 'Component image');
    await publish(component.id);

    const compositeCategory = await createCategory(`composite-cat${runId}`);
    const composite = await createProduct({
      name: `Composite ${runId}`,
      categoryId: compositeCategory.id,
      productType: 'composite',
      pricingMode: 'fixed',
      slug: `composite-${runId}`,
    });
    const compositeVariant = await createVariant(composite.id, {
      name: 'Box',
      sku: `SKU-M12-BOX-${runId}`,
      price: '10.00',
      stockQuantity: 10,
      isDefault: true,
    });
    const slotRes = await post(
      `/admin/products/${composite.id}/slots`,
      staffToken,
    )
      .send({ name: 'Choose one', minSelect: 1, maxSelect: 1 })
      .expect(201);
    const slot = (slotRes.body as Envelope<ProductDetailDto>).data.slots[0];
    await post(`/admin/slots/${slot.id}/options`, staffToken)
      .send({
        productId: component.id,
        variantId: componentVariant.id,
        quantity: 1,
      })
      .expect(201);
    await uploadMedia(composite.id, 'Composite image');
    await publish(composite.id);

    await del('/cart', clientToken).expect(204);
    await ensureCart();
    await post('/cart/items', clientToken)
      .send({
        variantId: compositeVariant.id,
        quantity: 1,
        components: [
          {
            slotId: slot.id,
            productId: component.id,
            variantId: componentVariant.id,
            quantity: 1,
          },
        ],
      })
      .expect(201);
    await post('/checkout/quote', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(200);
    await post('/checkout', clientToken)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(201);
  });

  it('archives and restores with the admin-only permission', async () => {
    const category = await createCategory(`archive-cat${runId}`);
    const product = await createProduct({
      name: `Archive ${runId}`,
      categoryId: category.id,
      productType: 'simple',
      slug: `archive-${runId}`,
    });
    await createVariant(product.id, {
      name: 'Default',
      sku: `SKU-M12-A-${runId}`,
      price: '3.00',
      stockQuantity: 1,
      isDefault: true,
    });
    await uploadMedia(product.id, 'Archive image');
    await publish(product.id);

    await post(`/admin/products/${product.id}/archive`, staffToken)
      .send({ reason: 'seasonal' })
      .expect(200);

    const vetRestore = await post(
      `/admin/products/${product.id}/restore`,
      vetToken,
    )
      .send({})
      .expect(403);
    expect((vetRestore.body as ErrorEnvelope).error.code).toBe('STAFF_ONLY');

    const restored = await post(
      `/admin/products/${product.id}/restore`,
      staffToken,
    )
      .send({})
      .expect(200);
    expect(
      (restored.body as Envelope<AdminProductDetailDto>).data.catalogStatus,
    ).toBe('draft');
  });
});
