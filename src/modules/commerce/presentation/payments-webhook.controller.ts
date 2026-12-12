import {
  Controller,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { IntegrationEventPublisher } from '../../../shared/integration/integration-event-publisher';
import { Public } from '../../../shared/cross-cutting/decorators';
import { HandlePaymentWebhookCommand } from '../application/commands/handle-payment-webhook.command';
import { PaymentWebhookAckDto } from '../application/dto/commerce.responses.dto';
import { PaymentWebhookRejected } from '../application/events/payment-webhook-rejected.event';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import { PaymentGatewayPort } from '../infrastructure/payment/payment-gateway.port';
import { sha256Hex } from '../infrastructure/payment/provider-signature';

interface RawBodyRequest {
  rawBody?: Buffer;
}

/**
 * Inbound payment gateway webhook (webhooks.yaml Payments, M11): the
 * configured adapter verifies the provider signature (generic HMAC for the
 * mock, `x-paystack-signature` for Paystack) instead of bearer auth, we answer
 * immediately, and the handler dedupes by provider event id. Never
 * rate-limited — provider retries must not be throttled (api-specification
 * §Rate Limits). Rejections alert Operations.
 */
@Controller('webhooks')
@Public()
@SkipThrottle()
@ApiTags('Webhooks')
export class PaymentsWebhookController {
  private readonly logger = new Logger(PaymentsWebhookController.name);

  constructor(
    private readonly commerce: CommerceFacadePort,
    private readonly gateway: PaymentGatewayPort,
    private readonly events: IntegrationEventPublisher,
  ) {}

  @Post('payments')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'receivePaymentWebhook',
    summary: 'Payment gateway webhook (capture / failure / refund)',
  })
  @ApiOkResponse({
    description:
      'Accepted — duplicates acknowledge without re-running side effects.',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_SIGNATURE — verification failed; alert raised.',
  })
  async receivePaymentWebhook(
    @Req() req: RawBodyRequest,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ): Promise<PaymentWebhookAckDto> {
    const rawBody = req.rawBody;
    // Fail closed: the adapter rejects with an unset secret for every delivery.
    if (!this.gateway.verifyWebhook(rawBody, headers)) {
      await this.events
        .publish(
          new PaymentWebhookRejected(
            {
              hourBucket: new Date().toISOString().slice(0, 13),
              reason: 'invalid_signature',
            },
            { aggregateType: 'PaymentWebhook' },
          ),
        )
        .catch((error: unknown) => {
          this.logger.error(
            'Failed to publish PaymentWebhookRejected',
            error instanceof Error ? error.stack : String(error),
          );
        });
      throw new HttpException(
        {
          code: 'INVALID_SIGNATURE',
          message: 'Webhook signature verification failed.',
        },
        HttpStatus.UNAUTHORIZED,
      );
    }

    const event = rawBody ? this.gateway.parseWebhook(rawBody) : null;
    if (!event) {
      this.logger.warn(
        'Payments webhook body is not a well-formed event; acknowledged without processing.',
      );
      return { received: true, duplicate: false, ignored: true };
    }

    return this.commerce.handlePaymentWebhook(
      new HandlePaymentWebhookCommand(event, sha256Hex(rawBody as Buffer)),
    );
  }
}
