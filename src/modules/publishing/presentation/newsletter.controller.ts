import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Inject } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../config/config.types';
import { Public } from '../../../shared/cross-cutting/decorators';
import { FORM_THROTTLE } from '../../care-coordination/presentation/form-throttle';
import { ConfirmNewsletterCommand } from '../application/commands/confirm-newsletter.command';
import { SubscribeNewsletterCommand } from '../application/commands/subscribe-newsletter.command';
import { UnsubscribeNewsletterCommand } from '../application/commands/unsubscribe-newsletter.command';
import {
  ConfirmNewsletterDto,
  SubscribeNewsletterDto,
} from '../application/dto/publishing.requests.dto';
import {
  NewsletterActionDto,
  NewsletterSubscriptionDto,
} from '../application/dto/publishing.responses.dto';
import { invalidToken } from '../application/errors';
import { PublishingFacadePort } from '../application/facades/publishing-facade-port';

/** Public newsletter capture and double opt-in (publishing.yaml M9). */
@Controller('newsletter')
@ApiTags('Publishing')
export class NewsletterController {
  constructor(
    private readonly publishing: PublishingFacadePort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('subscribe')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @Throttle(FORM_THROTTLE)
  @ApiOperation({
    operationId: 'subscribeNewsletter',
    summary: 'Newsletter email capture (rate limited, double opt-in)',
  })
  @ApiCreatedResponse({
    description: 'Subscription recorded as pending or already confirmed.',
  })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED.' })
  @ApiResponse({
    status: 429,
    description: 'RATE_LIMITED — 5 submissions per 10 minutes per IP.',
  })
  subscribe(
    @Body() body: SubscribeNewsletterDto,
  ): Promise<NewsletterSubscriptionDto> {
    return this.publishing.subscribeNewsletter(
      new SubscribeNewsletterCommand(body),
    );
  }

  @Get('confirm')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'confirmNewsletterRedirect',
    summary: 'Confirm a newsletter subscription and redirect to the frontend',
  })
  @ApiResponse({
    status: 302,
    description: 'Redirect with status=confirmed or status=invalid.',
  })
  async confirmRedirect(
    @Query('token') token: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    let status = 'invalid';
    if (token) {
      try {
        await this.publishing.confirmNewsletter(
          new ConfirmNewsletterCommand(token),
        );
        status = 'confirmed';
      } catch {
        status = 'invalid';
      }
    }
    res.redirect(302, this.redirectUrl('confirm', status));
  }

  @Post('confirm')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle(FORM_THROTTLE)
  @ApiOperation({
    operationId: 'confirmNewsletter',
    summary: 'Confirm a newsletter subscription with a signed token',
  })
  @ApiResponse({ status: 200, description: 'Subscription confirmed.' })
  @ApiBadRequestResponse({ description: 'INVALID_TOKEN.' })
  confirm(
    @Body() body: ConfirmNewsletterDto,
    @Query('token') queryToken: string | undefined,
  ): Promise<NewsletterSubscriptionDto> {
    const token = body.token ?? queryToken;
    if (!token) throw invalidToken();
    return this.publishing.confirmNewsletter(
      new ConfirmNewsletterCommand(token),
    );
  }

  @Get('unsubscribe')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'unsubscribeNewsletterRedirect',
    summary: 'Unsubscribe from newsletter email and redirect to the frontend',
  })
  @ApiResponse({
    status: 302,
    description: 'Neutral redirect to the frontend.',
  })
  async unsubscribeRedirect(
    @Query('token') token: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (token) {
      await this.publishing
        .unsubscribeNewsletter(new UnsubscribeNewsletterCommand(token))
        .catch(() => ({ status: 'unsubscribed' }));
    }
    res.redirect(302, this.redirectUrl('unsubscribe', 'unsubscribed'));
  }

  @Post('unsubscribe')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle(FORM_THROTTLE)
  @ApiOperation({
    operationId: 'unsubscribeNewsletter',
    summary: 'Unsubscribe from newsletter email (RFC 8058 one-click aware)',
  })
  @ApiResponse({ status: 200, description: 'Neutral unsubscribe response.' })
  unsubscribe(
    @Body() body: Record<string, unknown> | undefined,
    @Query('token') queryToken: string | undefined,
  ): Promise<NewsletterActionDto> {
    const bodyToken =
      body && typeof body.token === 'string' ? body.token : undefined;
    const token = bodyToken ?? queryToken;
    if (!token) return Promise.resolve({ status: 'unsubscribed' });
    return this.publishing.unsubscribeNewsletter(
      new UnsubscribeNewsletterCommand(token),
    );
  }

  private redirectUrl(kind: 'confirm' | 'unsubscribe', status: string): string {
    const base =
      kind === 'confirm'
        ? this.config.newsletter.confirmRedirectUrl
        : this.config.newsletter.unsubscribeRedirectUrl;
    const url = new URL(base);
    url.searchParams.set('status', status);
    return url.toString();
  }
}
