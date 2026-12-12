import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IdentityFacadePort } from '../../../identity/application/facades/identity-facade-port';
import {
  PaymentGatewayPort,
  PaymentGatewayUnavailableError,
} from '../../infrastructure/payment/payment-gateway.port';
import { newPaymentReference } from '../../infrastructure/payment/payment-reference';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { OrderPaymentLinkIssued } from '../events/commerce.events';

export interface IssuedPaymentSession {
  paymentId: string;
  checkoutUrl: string;
  reference: string;
}

/**
 * M11 hosted-checkout session issuance shared by Rx approval and the session
 * retry scan. A session is only persisted after the provider returns a URL;
 * a provider outage leaves the order `awaiting_payment` with no pending row so
 * the retry job can try again without creating duplicate payment attempts.
 */
@Injectable()
export class PaymentSessionService {
  private readonly logger = new Logger(PaymentSessionService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly gateway: PaymentGatewayPort,
    private readonly payments: PaymentRepository,
    private readonly identity: IdentityFacadePort,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async issueForOrder(input: {
    orderId: string;
    userId: string;
    amount: string;
    currency: string;
    idempotencyKey?: string | null;
  }): Promise<IssuedPaymentSession> {
    const user = await this.identity.getUserById(input.userId);
    if (!user?.email) {
      throw new PaymentGatewayUnavailableError(
        'The order owner has no email address for hosted checkout.',
      );
    }

    const reference = newPaymentReference();
    const session = await this.gateway.createPaymentSession({
      orderId: input.orderId,
      reference,
      amount: input.amount,
      currency: input.currency,
      email: user.email,
      callbackUrl: this.config.payments.callbackUrl,
    });

    const paymentId = await this.payments.createPendingWithSession({
      orderId: input.orderId,
      gateway: session.gateway,
      gatewayPaymentRef: session.reference,
      amount: input.amount,
      currency: input.currency,
      checkoutUrl: session.checkoutUrl,
      idempotencyKey: input.idempotencyKey ?? null,
    });

    await this.events.publish(
      new OrderPaymentLinkIssued(
        {
          orderId: PrefixedId.format('order', input.orderId),
          paymentId: PrefixedId.format('payment', paymentId),
          userId: PrefixedId.format('user', input.userId),
          checkoutUrl: session.checkoutUrl,
          amount: input.amount,
          currency: input.currency,
        },
        { aggregateType: 'Order', aggregateId: input.orderId },
      ),
    );

    this.logger.log(
      `Issued hosted checkout for order ${input.orderId} (${session.gateway}, ${input.amount} ${input.currency}).`,
    );
    return {
      paymentId,
      checkoutUrl: session.checkoutUrl,
      reference: session.reference,
    };
  }
}
