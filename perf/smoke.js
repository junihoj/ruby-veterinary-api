import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    public_reads: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 2),
      duration: __ENV.DURATION || '10s',
      exec: 'publicReads',
    },
    cart_flow: {
      executor: 'constant-vus',
      vus: 1,
      duration: __ENV.DURATION || '10s',
      startTime: '2s',
      exec: 'cartFlow',
    },
    checkout_flow: {
      executor: 'constant-vus',
      vus: 1,
      duration: __ENV.DURATION || '10s',
      startTime: '2s',
      exec: 'checkoutFlow',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{scenario:public_reads}': ['p(95)<300'],
    'http_req_duration{scenario:cart_flow}': ['p(95)<400'],
    'http_req_duration{scenario:checkout_flow}': ['p(95)<800'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:3000/api/v1';

export function publicReads() {
  const list = http.get(`${BASE}/products?limit=20`);
  check(list, { 'products 200': (r) => r.status === 200 });
  const body = list.json();
  const slug = body && body.data && body.data[0] && body.data[0].slug;
  if (slug) {
    const detail = http.get(`${BASE}/products/${slug}`);
    check(detail, { 'product detail 200': (r) => r.status === 200 });
  }
  const articles = http.get(`${BASE}/articles?limit=20`);
  check(articles, { 'articles 200': (r) => r.status === 200 });
  sleep(0.1);
}

export function cartFlow() {
  const login = http.post(
    `${BASE}/auth/login`,
    JSON.stringify({ email: __ENV.PERF_EMAIL, password: __ENV.PERF_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(login, {
    'login 200/201': (r) => r.status === 200 || r.status === 201,
  });
  const token =
    login.json('data.tokens.accessToken') || login.json('data.accessToken');
  if (!token) return;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  http.del(`${BASE}/cart`, null, { headers });
  const products = http.get(`${BASE}/products?limit=20`);
  const items = products.json('data') || [];
  const product = items.find((p) => p && p.slug);
  if (!product) return;
  const detail = http.get(`${BASE}/products/${product.slug}`).json('data');
  const variant = detail && (detail.variants || []).find((v) => v.id);
  if (!variant) return;
  const add = http.post(
    `${BASE}/cart/items`,
    JSON.stringify({ variantId: variant.id, quantity: 1 }),
    { headers },
  );
  check(add, { 'add cart item 201': (r) => r.status === 201 });
  const quote = http.post(
    `${BASE}/checkout/quote`,
    JSON.stringify({ fulfilmentMethod: 'pickup' }),
    { headers },
  );
  check(quote, { 'quote 200': (r) => r.status === 200 });
  sleep(0.2);
}

export function checkoutFlow() {
  const login = http.post(
    `${BASE}/auth/login`,
    JSON.stringify({
      email:
        __ENV.PERF_CHECKOUT_EMAIL ||
        'perf.checkout@ruby-veterinary.example.com',
      password: __ENV.PERF_PASSWORD || 'PerfLoadPass123!',
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(login, {
    'checkout login 200/201': (r) => r.status === 200 || r.status === 201,
  });
  const token =
    login.json('data.tokens.accessToken') || login.json('data.accessToken');
  if (!token) return;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  http.del(`${BASE}/cart`, null, { headers });
  const slug = __ENV.PERF_PRODUCT_SLUG || 'perf-smoke-product';
  const detail = http.get(`${BASE}/products/${slug}`);
  check(detail, { 'perf product 200': (r) => r.status === 200 });
  const variants = detail.json('data.variants') || [];
  const variant = variants.find((entry) => entry && entry.id);
  if (!variant) return;
  const add = http.post(
    `${BASE}/cart/items`,
    JSON.stringify({ variantId: variant.id, quantity: 1 }),
    { headers },
  );
  check(add, { 'checkout add cart item 201': (r) => r.status === 201 });
  const checkout = http.post(
    `${BASE}/checkout`,
    JSON.stringify({ fulfilmentMethod: 'pickup' }),
    { headers },
  );
  check(checkout, { 'checkout 201': (r) => r.status === 201 });
  sleep(0.2);
}
