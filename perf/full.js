// Full staging load profile: run with k6 run perf/full.js
// Env: BASE_URL, VUS, DURATION, PERF_EMAIL, PERF_PASSWORD.
// Thresholds follow runbooks/resilience-and-performance.md.
export { default as options } from './smoke.js';
export { publicReads, cartFlow, checkoutFlow } from './smoke.js';
