import { HttpException } from '@nestjs/common';
import type { AppConfig } from '../../../../config/config.types';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { ClinicContentFacadePort } from '../../../clinic-content/application/facades/clinic-content-facade-port';
import { IdentityFacadePort } from '../../../identity/application/facades/identity-facade-port';
import { PharmacyFacadePort } from '../../../pharmacy-authorisation/application/facades/pharmacy-facade-port';
import { CartRepository } from '../../infrastructure/repositories/cart.repository';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { StockConflictError } from '../../infrastructure/errors';
import {
  PaymentGatewayPort,
  PaymentGatewayUnavailableError,
} from '../../infrastructure/payment/payment-gateway.port';
import { CheckoutCommand } from '../commands/checkout.command';
import { CheckoutHandler } from './checkout.handler';

const CLINIC_PHONE = '+2348012345678';
const PET_ID = '9c1e2d3a-1111-4222-8333-444455556666';
const ORDER_ID = '11111111-2222-4333-8444-555555555555';
const USER_ID = '550e8400-e29b-41d4-a716-446655440000';

const config = {
  money: { currency: 'NGN', vatRatePercent: 7.5, shippingFlatAmountMinor: 0 },
  payments: {
    provider: 'mock',
    callbackUrl: 'https://clinic.test/payments/callback',
    windowHours: 24,
    rxPaymentWindowHours: 72,
    rxDecisionWindowDays: 14,
  },
  identity: {
    tokenSecret: 'test-token-secret',
    passwordResetTtlMinutes: 30,
    emailVerificationTtlHours: 24,
    requireVerifiedEmailFor: [],
    dataExportUrlTtlHours: 24,
  },
} as unknown as AppConfig;

/** Minimal order row toOrderDto can serialise (success-path fixture). */
function orderRowFixture(orderId: string, status: string) {
  return {
    id: orderId,
    status,
    currency: 'NGN',
    subtotal: { toString: () => '25.00' },
    taxTotal: { toString: () => '1.88' },
    shippingTotal: { toString: () => '0.00' },
    grandTotal: { toString: () => '26.88' },
    fulfilmentMethod: 'ship',
    shippingAddressJson: null,
    placedAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    hasRxLines: false,
    reservationExpiresAt: null,
    refundedTotal: { toString: () => '0.00' },
    items: [],
    fulfilments: [],
    payments: [],
  };
}

function cartRow(overrides?: {
  requiresPrescription?: boolean;
  petId?: string | null;
}) {
  return {
    id: '0b1f4a2e-9c3d-4f5a-8b7e-1d2c3f4a5b6c',
    status: 'open',
    items: [
      {
        id: '2f6f5f9a-1111-4222-8333-444455556666',
        productId: '3a7a6a9b-1111-4222-8333-444455556666',
        variantId: '4b8b7b9c-1111-4222-8333-444455556666',
        quantity: 2,
        petId: overrides?.petId ?? null,
        addedAt: new Date('2026-01-01T00:00:00Z'),
        variant: {
          name: 'Single pipette',
          price: { toString: () => '12.50' },
          currency: 'NGN',
          active: true,
        },
        product: {
          name: overrides?.requiresPrescription
            ? 'Amoxicillin 100mg'
            : 'Flea & Tick Spot-On',
          slug: overrides?.requiresPrescription
            ? 'amoxicillin-100mg'
            : 'flea-tick-spot-on',
          productType: 'simple',
          pricingMode: null,
          requiresPrescription: overrides?.requiresPrescription ?? false,
          isVirtual: false,
          isDownloadable: false,
          published: true,
        },
        components: [],
      },
    ],
  };
}

async function expectHttpException(
  promise: Promise<unknown>,
  status: number,
  code: string,
  messageContains?: string,
): Promise<void> {
  const error = await promise.then(
    () => {
      throw new Error('expected the handler to reject');
    },
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(HttpException);
  const http = error as HttpException;
  expect(http.getStatus()).toBe(status);
  expect(http.getResponse()).toMatchObject({ code });
  if (messageContains) {
    const response = http.getResponse() as { message?: unknown };
    expect(String(response.message)).toContain(messageContains);
  }
}

describe('commerce/CheckoutHandler', () => {
  const command = new CheckoutCommand(USER_ID, {
    fulfilmentMethod: 'pickup',
  });

  function buildHandler(overrides: {
    cart?: unknown;
    placeOrder?: jest.Mock;
    createPaymentSession?: jest.Mock;
    getClinicContact?: jest.Mock;
    submitHold?: jest.MockedFunction<PharmacyFacadePort['submitHold']>;
    getOrderStatus?: jest.Mock;
  }): {
    handler: CheckoutHandler;
    mocks: {
      submitHold: jest.MockedFunction<PharmacyFacadePort['submitHold']>;
      cancelOrder: jest.Mock;
      createPaymentSession: jest.Mock;
      getOrderStatus: jest.Mock;
    };
  } {
    const carts = {
      findOpenByUserId: jest.fn().mockResolvedValue(overrides.cart ?? null),
    } as unknown as CartRepository;
    const orders = {
      placeOrder:
        overrides.placeOrder ??
        jest.fn().mockResolvedValue({ orderId: ORDER_ID, items: [] }),
      findByIdempotencyKey: jest.fn(),
      findOwn: jest
        .fn()
        .mockResolvedValue(orderRowFixture(ORDER_ID, 'pending_payment')),
    } as unknown as OrderRepository;
    const cancelOrder = jest.fn().mockResolvedValue({
      cancelled: true,
      capturedPaymentId: null,
    });
    const payments = {
      cancelOrder,
      findPendingByOrder: jest.fn().mockResolvedValue({ id: 'pay-1' }),
      setCheckoutUrl: jest.fn().mockResolvedValue(undefined),
    } as unknown as PaymentRepository;
    const createPaymentSession =
      overrides.createPaymentSession ??
      jest.fn().mockResolvedValue({
        gateway: 'mock',
        reference: 'pi_mock_x',
        checkoutUrl: 'https://mock-payments.local/checkout/pi_mock_x',
      });
    const gateway = {
      name: 'mock',
      createPaymentSession,
    } as unknown as PaymentGatewayPort;
    const clinic = {
      getClinicContact:
        overrides.getClinicContact ??
        jest.fn().mockResolvedValue({ mainPhone: CLINIC_PHONE }),
    } as unknown as ClinicContentFacadePort;
    const submitHold =
      overrides.submitHold ??
      (
        jest.fn() as jest.MockedFunction<PharmacyFacadePort['submitHold']>
      ).mockResolvedValue([]);
    const getOrderStatus =
      overrides.getOrderStatus ?? jest.fn().mockResolvedValue(null);
    const pharmacy = {
      submitHold,
      getOrderStatus,
    } as unknown as PharmacyFacadePort;
    const identity = {
      getUserById: jest.fn().mockResolvedValue({ email: 'owner@example.com' }),
    } as unknown as IdentityFacadePort;
    const events = {
      publish: jest.fn().mockResolvedValue(undefined),
    } as unknown as IntegrationEventPublisher;
    return {
      handler: new CheckoutHandler(
        config,
        carts,
        orders,
        payments,
        gateway,
        clinic,
        pharmacy,
        identity,
        events,
      ),
      mocks: {
        submitHold,
        cancelOrder,
        createPaymentSession,
        getOrderStatus,
      },
    };
  }

  it('maps a gateway outage to 503 DEPENDENCY_UNAVAILABLE with the clinic phone', async () => {
    const { handler, mocks } = buildHandler({
      cart: cartRow(),
      createPaymentSession: jest
        .fn()
        .mockRejectedValue(new PaymentGatewayUnavailableError()),
    });

    await expectHttpException(
      handler.execute(command),
      503,
      'DEPENDENCY_UNAVAILABLE',
      CLINIC_PHONE,
    );
    expect(mocks.cancelOrder).toHaveBeenCalledWith(
      ORDER_ID,
      'payment_gateway_unavailable',
      ['pending_payment'],
    );
  });

  it('answers 400 VALIDATION_FAILED for an empty or missing cart', async () => {
    const { handler } = buildHandler({ cart: null });
    await expectHttpException(
      handler.execute(command),
      400,
      'VALIDATION_FAILED',
      'cart is empty',
    );
  });

  it('maps a lost stock race to 409 STOCK_CHANGED', async () => {
    const { handler } = buildHandler({
      cart: cartRow(),
      placeOrder: jest.fn().mockRejectedValue(new StockConflictError()),
    });

    await expectHttpException(
      handler.execute(command),
      409,
      'STOCK_CHANGED',
      'Stock changed',
    );
  });

  it('opens a hosted session for a non-Rx cart', async () => {
    const { handler, mocks } = buildHandler({ cart: cartRow() });
    const dto = await handler.execute(command);
    expect(mocks.createPaymentSession).toHaveBeenCalledTimes(1);
    expect(mocks.submitHold).not.toHaveBeenCalled();
    expect(dto.status).toBe('pending_payment');
  });

  describe('M11 approve-then-pay (Flow 4)', () => {
    const rxCommand = new CheckoutCommand(USER_ID, {
      fulfilmentMethod: 'ship',
    });

    it('places the hold per pet group, creates no session, fills status', async () => {
      const placed = {
        orderId: 'c0ffee00-1111-4222-8333-444455556666',
        items: [
          {
            id: '17e57ed0-1111-4222-8333-444455556666',
            productId: '3a7a6a9b-1111-4222-8333-444455556666',
            petId: PET_ID,
            requiresPrescription: true,
          },
        ],
      };
      const { handler, mocks } = buildHandler({
        cart: cartRow({ requiresPrescription: true, petId: PET_ID }),
        placeOrder: jest.fn().mockResolvedValue(placed),
        getOrderStatus: jest.fn().mockResolvedValue('pending'),
      });

      const dto = await handler.execute(rxCommand);

      expect(mocks.submitHold).toHaveBeenCalledTimes(1);
      expect(mocks.submitHold.mock.calls[0][0].input).toMatchObject({
        orderId: placed.orderId,
        userId: USER_ID,
        ownerNote: null,
        petGroups: [
          {
            petId: PET_ID,
            orderItemIds: ['17e57ed0-1111-4222-8333-444455556666'],
          },
        ],
      });
      expect(mocks.createPaymentSession).not.toHaveBeenCalled();
      expect(dto.prescriptionStatus).toBe('pending');
    });

    it('compensates the order away and surfaces the hold error', async () => {
      const placed = {
        orderId: 'c0ffee00-1111-4222-8333-444455556666',
        items: [
          {
            id: '17e57ed0-1111-4222-8333-444455556666',
            productId: '3a7a6a9b-1111-4222-8333-444455556666',
            petId: PET_ID,
            requiresPrescription: true,
          },
        ],
      };
      const { handler, mocks } = buildHandler({
        cart: cartRow({ requiresPrescription: true, petId: PET_ID }),
        placeOrder: jest.fn().mockResolvedValue(placed),
        submitHold: jest
          .fn()
          .mockRejectedValue(
            new HttpException(
              { code: 'PRIMARY_VET_REQUIRED', message: 'no vet' },
              422,
            ),
          ),
      });

      await expectHttpException(
        handler.execute(rxCommand),
        422,
        'PRIMARY_VET_REQUIRED',
      );
      expect(mocks.cancelOrder).toHaveBeenCalledWith(
        placed.orderId,
        'rx_hold_failed',
        ['awaiting_prescription'],
      );
    });
  });
});
