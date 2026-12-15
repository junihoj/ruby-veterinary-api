import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IdentityFacadePort } from '../../../identity/application/facades/identity-facade-port';
import { CreateSubscriptionCommand } from '../commands/create-subscription.command';
import { SubscriptionActivated } from '../events/commerce.events';
import { toSubscriptionDto } from '../dto/commerce.mapper';
import { SubscriptionDto } from '../dto/commerce.responses.dto';
import { emailVerificationRequired, unprocessable } from '../errors';
import { firstDueDate } from '../subscription-schedule';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { ProductRepository } from '../../infrastructure/repositories/product.repository';
import { SubscriptionRepository } from '../../infrastructure/repositories/subscription.repository';

/** Deterministic mock stored method (tests/dev; never production). */
const MOCK_AUTHORIZATION = 'mock_auth_default';

/**
 * POST /subscriptions (M3b/M11): auto-refill is physical simple/variable only —
 * virtual, downloadable, external, grouped, composite, and Rx products are all
 * 422 (commerce.md subscriptions invariant). M11 adds stored-method consent:
 * a `sourceOrderId` paid by the caller must contain the variant and a captured
 * provider authorization. Without one, production rejects the subscription;
 * the mock provider accepts a deterministic test authorization.
 */
@CommandHandler(CreateSubscriptionCommand)
export class CreateSubscriptionHandler implements ICommandHandler<CreateSubscriptionCommand> {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly subscriptions: SubscriptionRepository,
    private readonly products: ProductRepository,
    private readonly orders: OrderRepository,
    private readonly payments: PaymentRepository,
    private readonly events: IntegrationEventPublisher,
    private readonly identity: IdentityFacadePort,
  ) {}

  async execute(command: CreateSubscriptionCommand): Promise<SubscriptionDto> {
    const variantUuid = PrefixedId.tryAnyToUuid(command.input.variantId);
    const variant = variantUuid
      ? await this.products.findVariantWithProduct(variantUuid)
      : null;
    const product = variant?.product;
    if (!variant || !product) {
      throw unprocessable(
        'SUBSCRIPTION_NOT_AVAILABLE',
        'Only physical, in-stock-style simple or variable products can be subscribed to.',
      );
    }
    if (product.requiresPrescription) {
      throw unprocessable(
        'SUBSCRIPTION_NOT_ALLOWED_FOR_RX',
        'Prescription items cannot be auto-refilled. Please reorder with a fresh prescription.',
      );
    }
    const subscribable =
      variant.active === true &&
      product.published === true &&
      product.productType !== 'composite' &&
      product.productType !== 'grouped' &&
      product.productType !== 'external' &&
      product.isVirtual === false &&
      product.isDownloadable === false;
    if (!subscribable) {
      throw unprocessable(
        'SUBSCRIPTION_NOT_AVAILABLE',
        'Only physical, in-stock-style simple or variable products can be subscribed to.',
      );
    }

    if (this.config.identity.requireVerifiedEmailFor.includes('subscription')) {
      const account = await this.identity.getUserById(command.userId);
      if (!account || !account.emailVerified) {
        throw emailVerificationRequired(
          'Verify your email address before creating an auto-refill subscription.',
        );
      }
    }

    const { authorizationRef, authorizationProvider } =
      await this.resolveAuthorization(command, variant.id);

    const row = await this.subscriptions.create({
      userId: command.userId,
      productId: product.id,
      variantId: variant.id,
      petId: command.input.petId ?? null,
      frequency: command.input.frequency,
      nextOrderAt: firstDueDate(command.input.frequency),
      authorizationRef,
      authorizationProvider,
      consentAt: authorizationRef ? new Date() : null,
    });

    await this.events
      .publish(
        new SubscriptionActivated(
          {
            subscriptionId: PrefixedId.format('subscription', row.id),
            userId: PrefixedId.format('user', command.userId),
            productId: PrefixedId.format('product', product.id),
            variantId: PrefixedId.format('variant', variant.id),
            nextOrderAt: row.nextOrderAt.toISOString(),
          },
          { aggregateType: 'Subscription', aggregateId: row.id },
        ),
      )
      .catch(() => {
        // The outbox is durable; creation must not fail on a publish hiccup.
      });

    return toSubscriptionDto(row);
  }

  /**
   * A stored method comes from the caller's paid source order. The mock
   * provider accepts a deterministic authorization so tests and dev can
   * exercise the durable renewal job without a real merchant account.
   */
  private async resolveAuthorization(
    command: CreateSubscriptionCommand,
    variantId: string,
  ): Promise<{
    authorizationRef: string | null;
    authorizationProvider: string | null;
  }> {
    const sourceOrderId = command.input.sourceOrderId
      ? PrefixedId.tryAnyToUuid(command.input.sourceOrderId)
      : null;

    if (sourceOrderId) {
      const order = await this.orders.findOwnerPaidOrderWithVariant(
        sourceOrderId,
        command.userId,
        variantId,
      );
      if (!order) {
        throw unprocessable(
          'PAYMENT_METHOD_REQUIRED',
          'The source order must be yours, paid, and contain this item.',
        );
      }
      const payment = await this.payments.findCapturedByOrder(sourceOrderId);
      if (payment?.authorizationCode) {
        return {
          authorizationRef: payment.authorizationCode,
          authorizationProvider: payment.gateway,
        };
      }
      if (this.config.payments.provider !== 'mock') {
        throw unprocessable(
          'PAYMENT_METHOD_REQUIRED',
          'This order has no stored payment method. Please pay by card once to enable auto-refill.',
        );
      }
    }

    if (this.config.payments.provider !== 'mock') {
      throw unprocessable(
        'PAYMENT_METHOD_REQUIRED',
        'A stored payment method is required for auto-refill.',
      );
    }
    return {
      authorizationRef: MOCK_AUTHORIZATION,
      authorizationProvider: this.config.payments.provider,
    };
  }
}
