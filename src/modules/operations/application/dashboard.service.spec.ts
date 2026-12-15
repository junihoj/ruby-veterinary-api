import { DashboardService, DASHBOARD_CACHE_KEY } from './dashboard.service';
import type { AppConfig } from '../../../config/config.types';

function makeService(cacheSeed: unknown = undefined) {
  const store = new Map<string, unknown>();
  if (cacheSeed !== undefined) store.set(DASHBOARD_CACHE_KEY, cacheSeed);

  const cache = {
    get: jest.fn((key: string) => store.get(key)),
    set: jest.fn((key: string, value: unknown) => {
      store.set(key, value);
    }),
    delete: jest.fn((key: string) => {
      store.delete(key);
    }),
    clear: jest.fn(() => store.clear()),
  };
  const alerts = {
    countOpenBySeverity: jest
      .fn()
      .mockResolvedValue({ info: 2, warning: 1, critical: 0 }),
  };
  const care = {
    getDashboardCounts: jest.fn().mockResolvedValue({
      newAppointmentRequests: 3,
      intakeAwaitingTriage: 1,
      newHistoryUploads: 0,
    }),
  };
  const pharmacy = {
    getDashboardCounts: jest.fn().mockResolvedValue({
      pending: 4,
      queried: 1,
      oldestPendingAgeSeconds: 7200,
    }),
  };
  const commerce = {
    getDashboardCounts: jest.fn().mockResolvedValue({
      awaitingPrescription: 2,
      awaitingPayment: 1,
      awaitingFulfilment: 3,
      lowStock: 5,
    }),
  };
  const notifications = {
    countFailuresSince: jest.fn().mockResolvedValue(2),
  };
  const publishing = {
    getNewsletterCounts: jest.fn().mockResolvedValue({
      pending: 6,
      confirmed: 10,
    }),
  };
  const messaging = {
    getHandoffCounts: jest.fn().mockResolvedValue({ active: 1, unclaimed: 1 }),
    exportCareMessagingData: jest.fn(),
    applyAccountDeletion: jest.fn(),
  };
  const config = {
    operations: {
      pharmacySlaHours: 24,
      lowStockDefaultThreshold: 5,
      dashboardCacheSeconds: 30,
    },
  };

  const service = new DashboardService(
    config as unknown as AppConfig,
    cache as never,
    alerts as never,
    care as never,
    pharmacy as never,
    commerce as never,
    notifications as never,
    publishing as never,
    messaging,
  );
  return { service, cache, alerts, commerce };
}

describe('DashboardService', () => {
  it('assembles every section and caches the response', async () => {
    const { service, cache } = makeService();

    const first = await service.get();
    expect(first.cached).toBe(false);
    expect(first.dashboard.alerts.total).toBe(3);
    expect(first.dashboard.orders).toEqual({
      awaitingPrescription: 2,
      awaitingPayment: 1,
      awaitingFulfilment: 3,
    });
    expect(first.dashboard.inventory.lowStock).toBe(5);

    const second = await service.get();
    expect(second.cached).toBe(true);
    expect(second.dashboard).toBe(first.dashboard);
    expect(cache.set).toHaveBeenCalledTimes(1);
  });

  it('serves a pre-populated cache without touching facades', async () => {
    const { service, alerts } = makeService({
      alerts: { info: 0, warning: 0, critical: 0, total: 0 },
    });

    const result = await service.get();
    expect(result.cached).toBe(true);
    expect(alerts.countOpenBySeverity).not.toHaveBeenCalled();
  });

  it('recomputes after invalidation', async () => {
    const { service, cache, commerce } = makeService();
    await service.get();
    service.invalidate();
    expect(cache.delete).toHaveBeenCalledWith(DASHBOARD_CACHE_KEY);

    const again = await service.get();
    expect(again.cached).toBe(false);
    expect(commerce.getDashboardCounts).toHaveBeenCalledTimes(2);
  });
});
