import { HttpException, Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ClinicContentFacadePort } from '../../../clinic-content/application/facades/clinic-content-facade-port';
import { GetClinicContactQuery } from '../../../clinic-content/application/queries/get-clinic-contact.query';
import { IdentityFacadePort } from '../../../identity/application/facades/identity-facade-port';
import { SubmitPrescriptionHoldCommand } from '../../../pharmacy-authorisation/application/commands/submit-prescription-hold.command';
import { PharmacyFacadePort } from '../../../pharmacy-authorisation/application/facades/pharmacy-facade-port';
import {
  PaymentGatewayPort,
  PaymentGatewayUnavailableError,
} from '../../infrastructure/payment/payment-gateway.port';
import { newPaymentReference } from '../../infrastructure/payment/payment-reference';
import { CartRepository } from '../../infrastructure/repositories/cart.repository';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import {
  OrderRepository,
  PlaceOrderLine,
} from '../../infrastructure/repositories/order.repository';
import {
  assertCartCurrency,
  assertCartLinesEligible,
  cartLineRequiresPrescription,
} from '../cart-eligibility';
import { CheckoutCommand } from '../commands/checkout.command';
import { toOrderDto } from '../dto/commerce.mapper';
import { OrderDto } from '../dto/commerce.responses.dto';
import {
  badRequest,
  dependencyUnavailable,
  emailVerificationRequired,
  stockChanged,
} from '../errors';
import {
  DuplicateOrderKeyError,
  StockConflictError,
} from '../../infrastructure/errors';
import { computeTotals, fromMinor, moneyPolicyFrom } from '../money';
import { componentUnitPence, lineUnitPence } from '../line-pricing';
import { OrderPlaced } from '../events/commerce.events';

/**
 * Checkout (M11). Rx carts are approve-then-pay: the order is created
 * `awaiting_prescription` and **no payment row or provider session exists**
 * until every prescription request is approved. Non-Rx carts reserve stock,
 * create the pending payment row, and open a hosted-checkout session; a
 * provider outage compensates the order away.
 */
@CommandHandler(CheckoutCommand)
export class CheckoutHandler implements ICommandHandler<CheckoutCommand> {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly carts: CartRepository,
    private readonly orders: OrderRepository,
    private readonly payments: PaymentRepository,
    private readonly gateway: PaymentGatewayPort,
    private readonly clinic: ClinicContentFacadePort,
    private readonly pharmacy: PharmacyFacadePort,
    private readonly identity: IdentityFacadePort,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(command: CheckoutCommand): Promise<OrderDto> {
    const cart = await this.carts.findOpenByUserId(command.userId);
    if (!cart || cart.items.length === 0) {
      throw badRequest('Your cart is empty.');
    }
    const items = cart.items;
    assertCartLinesEligible(items, command.input.fulfilmentMethod);

    const policy = moneyPolicyFrom(this.config);
    assertCartCurrency(items, policy.currency);

    const hasRxLines = items.some(cartLineRequiresPrescription);
    if (
      hasRxLines &&
      this.config.identity.requireVerifiedEmailFor.includes('rx')
    ) {
      const account = await this.identity.getUserById(command.userId);
      if (!account || !account.emailVerified) {
        throw emailVerificationRequired(
          'Verify your email address before checking out with prescription items.',
        );
      }
    }
    const method = command.input.fulfilmentMethod;
    const totals = computeTotals(
      items.map((item) => lineUnitPence(item) * item.quantity),
      method,
      policy,
    );

    const lines: PlaceOrderLine[] = items.map((item) => {
      const unitMinor = lineUnitPence(item);
      return {
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
        unitPrice: fromMinor(unitMinor),
        lineTotal: fromMinor(unitMinor * item.quantity),
        petId: item.petId,
        requiresPrescription: cartLineRequiresPrescription(item),
        components: item.components.map((component) => ({
          slotId: component.slotId,
          productId: component.productId,
          variantId: component.variantId,
          quantity: component.quantity,
          unitPrice: fromMinor(componentUnitPence(component)),
        })),
      };
    });

    const paymentReference = hasRxLines ? null : newPaymentReference();
    const reservationExpiresAt = hasRxLines
      ? null
      : this.hoursFromNow(this.config.payments.windowHours);

    let placed: {
      orderId: string;
      items: {
        id: string;
        petId: string | null;
        requiresPrescription: boolean;
      }[];
    };
    try {
      placed = await this.orders.placeOrder({
        userId: command.userId,
        cartId: cart.id,
        method,
        shippingAddress: command.input.shippingAddress ?? null,
        totals,
        lines,
        intent:
          hasRxLines || !paymentReference
            ? null
            : {
                gateway: this.gateway.name,
                gatewayPaymentRef: paymentReference,
              },
        idempotencyKey: command.idempotencyKey ?? null,
        reservationExpiresAt,
      });
    } catch (error) {
      if (error instanceof StockConflictError) {
        throw stockChanged(
          'Stock changed while you were checking out. Please review your cart and try again.',
        );
      }
      // Retries never double-order: replay the original when the same key
      // won the unique-constraint race (interceptor record lost mid-flight).
      if (error instanceof DuplicateOrderKeyError && command.idempotencyKey) {
        const original = await this.orders.findByIdempotencyKey(
          command.idempotencyKey,
        );
        if (original && original.userId === command.userId) {
          return toOrderDto(original);
        }
      }
      throw error;
    }

    // Flow 4: an Rx order is created `awaiting_prescription`; the pharmacy
    // hold is placed synchronously right after the order commits. A hold that
    // cannot stand (e.g. no current primary vet) compensates the order away
    // before the error reaches the client.
    if (hasRxLines) {
      const groups = new Map<string, string[]>();
      for (const item of placed.items) {
        if (!item.requiresPrescription || !item.petId) continue;
        groups.set(item.petId, [...(groups.get(item.petId) ?? []), item.id]);
      }
      try {
        await this.pharmacy.submitHold(
          new SubmitPrescriptionHoldCommand({
            orderId: placed.orderId,
            userId: command.userId,
            ownerNote: null,
            petGroups: [...groups.entries()].map(([petId, orderItemIds]) => ({
              petId,
              orderItemIds,
            })),
          }),
        );
      } catch (error) {
        await this.payments.cancelOrder(placed.orderId, 'rx_hold_failed', [
          'awaiting_prescription',
        ]);
        throw error;
      }
    } else {
      await this.openHostedSession(
        placed.orderId,
        command.userId,
        totals.grandTotal,
        totals.currency,
        paymentReference as string,
      );
    }

    await this.publishPlaced(command.userId, placed.orderId, totals, method, {
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      hasRx: hasRxLines,
    });

    const order = await this.orders.findOwn(command.userId, placed.orderId);
    const dto = toOrderDto(order as NonNullable<typeof order>);
    if (hasRxLines) {
      dto.prescriptionStatus = await this.pharmacy.getOrderStatus(
        placed.orderId,
      );
    }
    return dto;
  }

  /** Non-Rx: create the hosted session after the order commits; compensate on failure. */
  private async openHostedSession(
    orderId: string,
    userId: string,
    amount: string,
    currency: string,
    reference: string,
  ): Promise<void> {
    try {
      const user = await this.identity.getUserById(userId);
      if (!user?.email) {
        throw new PaymentGatewayUnavailableError(
          'The order owner has no email address for hosted checkout.',
        );
      }
      const session = await this.gateway.createPaymentSession({
        orderId,
        reference,
        amount,
        currency,
        email: user.email,
        callbackUrl: this.config.payments.callbackUrl,
      });
      const payment = await this.payments.findPendingByOrder(orderId);
      if (payment) {
        await this.payments.setCheckoutUrl(payment.id, session.checkoutUrl);
      }
    } catch (error) {
      // Gateway outage: the order cannot stand without a payable session.
      await this.payments.cancelOrder(orderId, 'payment_gateway_unavailable', [
        'pending_payment',
      ]);
      if (error instanceof PaymentGatewayUnavailableError) {
        throw await this.dependencyUnavailable();
      }
      throw error;
    }
  }

  private async publishPlaced(
    userId: string,
    orderId: string,
    totals: { grandTotal: string; currency: string },
    method: string,
    extra: { itemCount: number; hasRx: boolean },
  ): Promise<void> {
    try {
      await this.events.publish(
        new OrderPlaced(
          {
            orderId: PrefixedId.format('order', orderId),
            userId: PrefixedId.format('user', userId),
            status: extra.hasRx ? 'awaiting_prescription' : 'pending_payment',
            amount: totals.grandTotal,
            currency: totals.currency,
            method,
            itemCount: extra.itemCount,
            hasRx: extra.hasRx,
          },
          { aggregateType: 'Order', aggregateId: orderId },
        ),
      );
    } catch {
      // The outbox publisher is durable; a publish failure must not undo a
      // committed order — the dispatcher retries persisted events.
    }
  }

  private hoursFromNow(hours: number): Date {
    return new Date(Date.now() + hours * 60 * 60 * 1000);
  }

  /** Graceful Degradation Contract: plain-language fallback + clinic phone. */
  private async dependencyUnavailable(): Promise<HttpException> {
    let suffix = '';
    try {
      const contact = await this.clinic.getClinicContact(
        new GetClinicContactQuery(),
      );
      suffix = ` or call the clinic on ${contact.mainPhone}`;
    } catch {
      // Clinic contact unavailable — degrade the message, never the status.
    }
    return dependencyUnavailable(
      `Payment is temporarily unavailable. Please try again later${suffix}.`,
    );
  }
}
