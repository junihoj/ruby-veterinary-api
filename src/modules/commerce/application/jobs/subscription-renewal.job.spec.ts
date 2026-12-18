import type { AppConfig } from '../../../../config/config.types';
import type { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import type { JobsPort } from '../../../../shared/jobs/jobs.port';
import type { IdentityFacadePort } from '../../../identity/application/facades/identity-facade-port';
import { StockConflictError } from '../../infrastructure/errors';
import {
  PaymentGatewayUnavailableError,
  type PaymentGatewayPort,
} from '../../infrastructure/payment/payment-gateway.port';
import type { OrderRepository } from '../../infrastructure/repositories/order.repository';
import type { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import type { SubscriptionRepository } from '../../infrastructure/repositories/subscription.repository';
import { SubscriptionRenewalJob } from './subscription-renewal.job';

/**
 * Durable renewal behaviour (M11): a due row is claimed, placed as a system
 * order, charged with the stored authorization, captured, and the schedule
 * advanced; a stock conflict pauses; a decline enters the dunning schedule.
 */

const DUE_AT = new Date('2026-01-01T00:00:00.000Z');
const ORDER_ID = '11111111-2222-4333-8444-555555555555';

const config = {
  jobs: { enabled: false },
  money: { currency: 'NGN', vatRatePercent: 7.5, shippingFlatAmountMinor: 0 },
  payments: { provider: 'mock', windowHours: 24 },
  subscriptions: {
    renewalCron: '*/5 * * * *',
    maxAttempts: 3,
    retryDays: [1, 3, 5],
  },
} as AppConfig;

function dueRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    userId: '00000000-0000-4000-8000-000000000002',
    productId: '00000000-0000-4000-8000-000000000003',
    petId: null,
    frequency: 'monthly',
    nextOrderAt: DUE_AT,
    renewalAttempts: 0,
    authorizationRef: 'auth_stored',
    product: { id: 'p', requiresPrescription: false },
    variant: {
      id: '00000000-0000-4000-8000-000000000004',
      name: 'Single pack',
      price: { toString: () => '12.50' },
      active: true,
    },
    ...overrides,
  };
}

function buildJob(options: {
  rows?: ReturnType<typeof dueRow>[];
  placeOrder?: jest.Mock;
  charge?: jest.Mock;
  currentAttempts?: number;
}) {
  const rows = options.rows ?? [dueRow()];
  const mocks = {
    listDue: jest.fn().mockResolvedValue(rows),
    claimDue: jest.fn().mockResolvedValue(true),
    claimRenewal: jest
      .fn()
      .mockResolvedValue({ id: 'renewal-1', status: 'pending', attempts: 1 }),
    markRenewalSucceeded: jest.fn().mockResolvedValue(undefined),
    markRenewalFailed: jest.fn().mockResolvedValue(undefined),
    recordRenewalSuccess: jest.fn().mockResolvedValue(undefined),
    recordRenewalFailure: jest.fn().mockResolvedValue(undefined),
    pauseWithReason: jest.fn().mockResolvedValue(undefined),
    currentAttempts: jest.fn().mockResolvedValue(options.currentAttempts ?? 0),
    placeOrder:
      options.placeOrder ??
      jest.fn().mockResolvedValue({ orderId: ORDER_ID, items: [] }),
    findPendingByOrder: jest.fn().mockResolvedValue({ id: 'pay-1' }),
    confirmCapture: jest.fn().mockResolvedValue({
      captured: true,
      grantIds: [],
      productIds: [],
    }),
    cancelOrder: jest.fn().mockResolvedValue({
      cancelled: true,
      capturedPaymentId: null,
    }),
    charge:
      options.charge ??
      jest.fn().mockResolvedValue({
        providerReference: 'ch_1',
        status: 'succeeded',
        authorizationCode: 'auth_stored',
      }),
    publish: jest.fn().mockResolvedValue(undefined),
    getUserById: jest
      .fn()
      .mockResolvedValue({ id: 'u', email: 'owner@example.com' }),
  };

  const job = new SubscriptionRenewalJob(
    config,
    { work: jest.fn(), schedule: jest.fn() } as unknown as JobsPort,
    {
      listDue: mocks.listDue,
      claimDue: mocks.claimDue,
      claimRenewal: mocks.claimRenewal,
      markRenewalSucceeded: mocks.markRenewalSucceeded,
      markRenewalFailed: mocks.markRenewalFailed,
      recordRenewalSuccess: mocks.recordRenewalSuccess,
      recordRenewalFailure: mocks.recordRenewalFailure,
      pauseWithReason: mocks.pauseWithReason,
      currentAttempts: mocks.currentAttempts,
    } as unknown as SubscriptionRepository,
    {
      placeOrder: mocks.placeOrder,
    } as unknown as OrderRepository,
    {
      findPendingByOrder: mocks.findPendingByOrder,
      confirmCapture: mocks.confirmCapture,
      cancelOrder: mocks.cancelOrder,
    } as unknown as PaymentRepository,
    {
      name: 'mock',
      chargeStoredMethod: mocks.charge,
    } as unknown as PaymentGatewayPort,
    {
      getUserById: mocks.getUserById,
    } as unknown as IdentityFacadePort,
    { publish: mocks.publish } as unknown as IntegrationEventPublisher,
  );

  return { job, mocks };
}

describe('commerce/SubscriptionRenewalJob', () => {
  it('claims, charges the stored method, captures, and resets the schedule', async () => {
    const { job, mocks } = buildJob({});
    await job.scan();

    expect(mocks.claimDue).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      DUE_AT,
      expect.any(Date),
    );
    expect(mocks.placeOrder).toHaveBeenCalledTimes(1);
    expect(mocks.charge).toHaveBeenCalledWith(
      expect.objectContaining({ authorizationRef: 'auth_stored' }),
    );
    expect(mocks.confirmCapture).toHaveBeenCalledTimes(1);
    expect(mocks.markRenewalSucceeded).toHaveBeenCalledWith(
      'renewal-1',
      ORDER_ID,
    );
    expect(mocks.recordRenewalSuccess).toHaveBeenCalled();
    const names = (mocks.publish.mock.calls as unknown[][]).map(
      (call) => (call[0] as { eventName: string }).eventName,
    );
    expect(names).toContain('SubscriptionRenewed');
    expect(names).toContain('PaymentCaptured');
  });

  it('pauses immediately on a stock conflict instead of ordering', async () => {
    const { job, mocks } = buildJob({
      placeOrder: jest.fn().mockRejectedValue(new StockConflictError()),
    });
    await job.scan();

    expect(mocks.charge).not.toHaveBeenCalled();
    expect(mocks.markRenewalFailed).toHaveBeenCalledWith(
      'renewal-1',
      'stock_unavailable',
    );
    expect(mocks.pauseWithReason).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      'stock_unavailable',
    );
  });

  it('schedules a retry when the stored charge is declined', async () => {
    const { job, mocks } = buildJob({
      charge: jest.fn().mockResolvedValue({
        providerReference: 'ch_1',
        status: 'failed',
        failureReason: 'declined',
      }),
    });
    await job.scan();

    expect(mocks.confirmCapture).not.toHaveBeenCalled();
    expect(mocks.cancelOrder).toHaveBeenCalledWith(
      ORDER_ID,
      'subscription_renewal_failed',
      ['pending_payment'],
    );
    expect(mocks.recordRenewalFailure).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      expect.objectContaining({ failureReason: 'declined' }),
    );
  });

  it('pauses once the dunning attempts are exhausted', async () => {
    const { job, mocks } = buildJob({
      currentAttempts: 2,
      charge: jest.fn().mockResolvedValue({
        providerReference: 'ch_1',
        status: 'failed',
        failureReason: 'declined',
      }),
    });
    await job.scan();

    expect(mocks.pauseWithReason).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      'declined',
    );
  });

  it('pauses Rx subscriptions without charging', async () => {
    const { job, mocks } = buildJob({
      rows: [
        dueRow({
          product: { id: 'p', requiresPrescription: true },
        }),
      ],
    });
    await job.scan();

    expect(mocks.charge).not.toHaveBeenCalled();
    expect(mocks.pauseWithReason).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      'prescription_requires_review',
    );
  });

  it('compensates and schedules a retry with no success event when the stored charge throws', async () => {
    const { job, mocks } = buildJob({
      charge: jest.fn().mockRejectedValue(new PaymentGatewayUnavailableError()),
    });
    await job.scan();

    expect(mocks.placeOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `sub:00000000-0000-4000-8000-000000000001:${DUE_AT.toISOString()}:1`,
      }),
    );
    expect(mocks.charge).toHaveBeenCalledWith(
      expect.objectContaining({
        reference: 'sub_00000000-0000-4000-8000-000000000001_1767225600_1',
      }),
    );
    // Compensation: cancel the pending order (which releases its reservation)
    // and record the failed renewal attempt for dunning.
    expect(mocks.cancelOrder).toHaveBeenCalledWith(
      ORDER_ID,
      'subscription_renewal_failed',
      ['pending_payment'],
    );
    expect(mocks.confirmCapture).not.toHaveBeenCalled();
    expect(mocks.markRenewalSucceeded).not.toHaveBeenCalled();
    expect(mocks.recordRenewalSuccess).not.toHaveBeenCalled();
    expect(mocks.markRenewalFailed).toHaveBeenCalledWith(
      'renewal-1',
      'payment_gateway_unavailable',
    );
    expect(mocks.recordRenewalFailure).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      expect.objectContaining({
        failureReason: 'payment_gateway_unavailable',
        nextRetryAt: expect.any(Date) as unknown,
      }),
    );
    const events = (mocks.publish.mock.calls as unknown[][]).map(
      (call) => call[0] as { eventName: string; payload?: unknown },
    );
    const names = events.map((event) => event.eventName);
    expect(names).not.toContain('SubscriptionRenewed');
    expect(names).not.toContain('PaymentCaptured');
    const failed = events.find(
      (event) => event.eventName === 'SubscriptionRenewalFailed',
    );
    // The failure event is the operations alert producer's source.
    expect(failed).toBeDefined();
    expect(failed?.payload).toMatchObject({
      reason: 'payment_gateway_unavailable',
    });
  });

  it('treats a bounded stored-charge timeout as unavailable without capturing or emitting success', async () => {
    const { job, mocks } = buildJob({
      charge: jest.fn(
        () =>
          new Promise((_, reject) => {
            setTimeout(
              () => reject(new PaymentGatewayUnavailableError('timeout')),
              10,
            );
          }),
      ),
    });
    await job.scan();

    expect(mocks.cancelOrder).toHaveBeenCalledWith(
      ORDER_ID,
      'subscription_renewal_failed',
      ['pending_payment'],
    );
    expect(mocks.confirmCapture).not.toHaveBeenCalled();
    expect(mocks.markRenewalSucceeded).not.toHaveBeenCalled();
    expect(mocks.recordRenewalSuccess).not.toHaveBeenCalled();
    expect(mocks.markRenewalFailed).toHaveBeenCalledWith(
      'renewal-1',
      'payment_gateway_unavailable',
    );
    expect(mocks.recordRenewalFailure).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      expect.objectContaining({
        failureReason: 'payment_gateway_unavailable',
        nextRetryAt: expect.any(Date) as unknown,
      }),
    );
    const names = (mocks.publish.mock.calls as unknown[][]).map(
      (call) => (call[0] as { eventName: string }).eventName,
    );
    expect(names).not.toContain('SubscriptionRenewed');
    expect(names).not.toContain('PaymentCaptured');
    expect(names).toContain('SubscriptionRenewalFailed');
  });

  it('pauses dunning once provider-unavailable attempts are exhausted', async () => {
    const { job, mocks } = buildJob({
      currentAttempts: 2,
      charge: jest.fn().mockRejectedValue(new PaymentGatewayUnavailableError()),
    });
    await job.scan();

    expect(mocks.cancelOrder).toHaveBeenCalledWith(
      ORDER_ID,
      'subscription_renewal_failed',
      ['pending_payment'],
    );
    expect(mocks.pauseWithReason).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      'payment_gateway_unavailable',
    );
    expect(mocks.recordRenewalFailure).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      expect.objectContaining({
        failureReason: 'payment_gateway_unavailable',
        nextRetryAt: null,
      }),
    );
    expect(mocks.confirmCapture).not.toHaveBeenCalled();
  });
});
