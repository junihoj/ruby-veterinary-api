import 'dotenv/config';

interface Sample {
  name: string;
  ms: number;
  ok: boolean;
}
const BASE = (process.env.BASE_URL ?? 'http://localhost:3000/api/v1').replace(
  /\/+$/,
  '',
);
const EMAIL = process.env.PERF_EMAIL ?? 'perf.load@ruby-veterinary.example.com';
const CHECKOUT_EMAIL =
  process.env.PERF_CHECKOUT_EMAIL ??
  'perf.checkout@ruby-veterinary.example.com';
const PASSWORD = process.env.PERF_PASSWORD ?? 'PerfLoadPass123!';
const PERF_PRODUCT_SLUG = process.env.PERF_PRODUCT_SLUG ?? 'perf-smoke-product';
const samples: Sample[] = [];

async function request(
  name: string,
  url: string,
  init: RequestInit = {},
  expected: number[] = [200],
): Promise<Response> {
  const started = performance.now();
  const res = await fetch(`${BASE}${url}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const ms = performance.now() - started;
  samples.push({ name, ms, ok: expected.includes(res.status) });
  return res;
}

/**
 * Warm-up request: not recorded as a sample. CI starts the API right before
 * the smoke, so the first request pays connection-pool/JIT/cache cold-start
 * costs that are not representative of steady-state latency.
 */
async function warmup(
  url: string,
  init: RequestInit = {},
  expected: number[] = [200],
): Promise<Response | null> {
  try {
    const res = await fetch(`${BASE}${url}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    if (!expected.includes(res.status)) return null;
    return res;
  } catch {
    // Best effort: the measured phase reports real failures.
    return null;
  }
}

function p95(name: string): number {
  const values = samples
    .filter((s) => s.name === name)
    .map((s) => s.ms)
    .sort((a, b) => a - b);
  if (values.length === 0) return 0;
  return values[
    Math.min(values.length - 1, Math.ceil(values.length * 0.95) - 1)
  ];
}

async function login(name: string, email: string): Promise<string> {
  const loginRes = await request(
    name,
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ email, password: PASSWORD }),
    },
    [200, 201],
  );
  const loginBody = (await loginRes.json()) as {
    data?: { tokens?: { accessToken?: string }; accessToken?: string };
  };
  return (
    loginBody.data?.tokens?.accessToken ?? loginBody.data?.accessToken ?? ''
  );
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('perf smoke must not run against production.');
  }

  // Ramp-up: warm public reads, auth/cart/quote, and checkout once, unrecorded.
  const warmList = await warmup('/products?limit=20');
  if (warmList) {
    const warmBody = (await warmList.json()) as {
      data?: Array<{ slug?: string }>;
    };
    const warmSlug = warmBody.data?.[0]?.slug;
    if (warmSlug) await warmup(`/products/${warmSlug}`);
  }
  await warmup('/articles?limit=20');
  await warmup(
    '/chat/session',
    {
      method: 'POST',
      headers: { Origin: process.env.PERF_ORIGIN ?? 'http://localhost:3001' },
      body: JSON.stringify({}),
    },
    [200, 429],
  );

  for (let i = 0; i < 20; i += 1) {
    const list = await request('products', '/products?limit=20');
    const body = (await list.json()) as { data?: Array<{ slug?: string }> };
    const slug = body.data?.[0]?.slug;
    if (slug) await request('product_detail', `/products/${slug}`);
    await request('articles', '/articles?limit=20');
  }

  const token = await login('login', EMAIL);
  if (token) {
    const auth = { Authorization: `Bearer ${token}` };
    // Warm cart add/quote before the loop so the first recorded sample is
    // steady-state, not the first Prisma cart transaction.
    const warmList = await warmup('/products?limit=20');
    if (warmList) {
      const warmBody = (await warmList.json()) as {
        data?: Array<{ slug?: string }>;
      };
      const warmSlug = warmBody.data?.[0]?.slug;
      if (warmSlug) {
        const warmDetailRes = await warmup(`/products/${warmSlug}`);
        if (warmDetailRes) {
          const warmDetail = (
            (await warmDetailRes.json()) as {
              data?: { variants?: Array<{ id?: string }> };
            }
          ).data;
          const warmVariantId = warmDetail?.variants?.[0]?.id;
          if (warmVariantId) {
            await warmup(
              '/cart/items',
              {
                method: 'POST',
                headers: auth,
                body: JSON.stringify({ variantId: warmVariantId, quantity: 1 }),
              },
              [201],
            );
            await warmup(
              '/checkout/quote',
              {
                method: 'POST',
                headers: auth,
                body: JSON.stringify({ fulfilmentMethod: 'pickup' }),
              },
              [200],
            );
            await warmup('/cart', { method: 'DELETE', headers: auth }, [204]);
          }
        }
      }
    }
    for (let i = 0; i < 20; i += 1) {
      const listRes = await request('products', '/products?limit=20');
      const listBody = (await listRes.json()) as {
        data?: Array<{ slug?: string }>;
      };
      const slug = listBody.data?.[0]?.slug;
      if (slug) {
        const detailRes = await request('product_detail', `/products/${slug}`);
        const detail = (
          (await detailRes.json()) as {
            data?: { variants?: Array<{ id?: string }> };
          }
        ).data;
        const variantId = detail?.variants?.[0]?.id;
        if (variantId) {
          await request(
            'cart_add',
            '/cart/items',
            {
              method: 'POST',
              headers: auth,
              body: JSON.stringify({ variantId, quantity: 1 }),
            },
            [201],
          );
          await request('quote', '/checkout/quote', {
            method: 'POST',
            headers: auth,
            body: JSON.stringify({ fulfilmentMethod: 'pickup' }),
          });
        }
      }
    }
  }

  // Checkout with the mock gateway against the dedicated perf fixture. The
  // checkout client is separate from the load client so k6 scenarios can run
  // concurrently without sharing one open cart.
  const checkoutToken = await login('login_checkout', CHECKOUT_EMAIL);
  if (checkoutToken) {
    const auth = { Authorization: `Bearer ${checkoutToken}` };
    // Warm the checkout transaction once, unrecorded, against the dedicated
    // fixture (two orders per smoke run; stock is high and reset by perf:seed).
    const warmDetailRes = await warmup(`/products/${PERF_PRODUCT_SLUG}`);
    if (warmDetailRes) {
      const warmDetail = (
        (await warmDetailRes.json()) as {
          data?: { variants?: Array<{ id?: string }> };
        }
      ).data;
      const warmVariantId = warmDetail?.variants?.[0]?.id;
      if (warmVariantId) {
        await warmup('/cart', { method: 'DELETE', headers: auth }, [204]);
        await warmup(
          '/cart/items',
          {
            method: 'POST',
            headers: auth,
            body: JSON.stringify({ variantId: warmVariantId, quantity: 1 }),
          },
          [201],
        );
        await warmup(
          '/checkout',
          {
            method: 'POST',
            headers: auth,
            body: JSON.stringify({ fulfilmentMethod: 'pickup' }),
          },
          [201],
        );
      }
    }
    await request(
      'cart_clear',
      '/cart',
      { method: 'DELETE', headers: auth },
      [204],
    );
    const detailRes = await request(
      'perf_product_detail',
      `/products/${PERF_PRODUCT_SLUG}`,
    );
    const detail = (
      (await detailRes.json()) as {
        data?: { variants?: Array<{ id?: string }> };
      }
    ).data;
    const variantId = detail?.variants?.[0]?.id;
    if (variantId) {
      await request(
        'cart_add',
        '/cart/items',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ variantId, quantity: 1 }),
        },
        [201],
      );
      await request(
        'checkout',
        '/checkout',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ fulfilmentMethod: 'pickup' }),
        },
        [201],
      );
    }
  }

  for (let i = 0; i < 3; i += 1) {
    await request('chat_session', '/chat/session', {
      method: 'POST',
      headers: { Origin: process.env.PERF_ORIGIN ?? 'http://localhost:3001' },
      body: JSON.stringify({}),
    });
  }

  const budgets: Record<string, number> = {
    products: 300,
    product_detail: 300,
    articles: 300,
    cart_add: 400,
    quote: 400,
    checkout: 800,
    chat_session: 300,
  };
  const failed = samples.filter((s) => !s.ok);
  const breaches = Object.entries(budgets).filter(
    ([name, budget]) => p95(name) > budget,
  );
  const missing = Object.keys(budgets).filter(
    (name) => !samples.some((sample) => sample.name === name),
  );
  const report = {
    baseUrl: BASE,
    generatedAt: new Date().toISOString(),
    samples: samples.length,
    failed: failed.length,
    missing,
    p95: Object.fromEntries(
      Object.keys(budgets).map((name) => [name, Math.round(p95(name))]),
    ),
    budgets,
    passed:
      failed.length === 0 && breaches.length === 0 && missing.length === 0,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
