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
const PASSWORD = process.env.PERF_PASSWORD ?? 'PerfLoadPass123!';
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

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('perf smoke must not run against production.');
  }
  for (let i = 0; i < 10; i += 1) {
    const list = await request('products', '/products?limit=20');
    const body = (await list.json()) as { data?: Array<{ slug?: string }> };
    const slug = body.data?.[0]?.slug;
    if (slug) await request('product_detail', `/products/${slug}`);
    await request('articles', '/articles?limit=20');
  }
  const loginRes = await request(
    'login',
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    },
    [200, 201],
  );
  const loginBody = (await loginRes.json()) as {
    data?: { tokens?: { accessToken?: string }; accessToken?: string };
  };
  const token =
    loginBody.data?.tokens?.accessToken ?? loginBody.data?.accessToken;
  if (token) {
    const auth = { Authorization: `Bearer ${token}` };
    for (let i = 0; i < 5; i += 1) {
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
    chat_session: 300,
  };
  const failed = samples.filter((s) => !s.ok);
  const breaches = Object.entries(budgets).filter(
    ([name, budget]) => p95(name) > budget,
  );
  const report = {
    baseUrl: BASE,
    generatedAt: new Date().toISOString(),
    samples: samples.length,
    failed: failed.length,
    p95: Object.fromEntries(
      Object.keys(budgets).map((name) => [name, Math.round(p95(name))]),
    ),
    budgets,
    passed: failed.length === 0 && breaches.length === 0,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
