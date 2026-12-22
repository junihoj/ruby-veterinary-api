import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';

export type NewsletterTokenPurpose =
  'newsletter-confirm' | 'newsletter-unsubscribe';

interface NewsletterTokenClaims {
  v: 1;
  sub: string;
  email: string;
  purpose: NewsletterTokenPurpose;
  iat: number;
  exp: number;
  cv: string;
}

export type VerifiedNewsletterToken = NewsletterTokenClaims;

export class InvalidNewsletterTokenError extends Error {
  constructor(message = 'Invalid or expired newsletter token.') {
    super(message);
    this.name = 'InvalidNewsletterTokenError';
  }
}

/**
 * Stateless HMAC-SHA256 token service for the double opt-in flow. The
 * `consented_at` timestamp is the consent version, so a re-subscribe invalidates
 * older confirmation links without storing token rows.
 */
@Injectable()
export class NewsletterTokenService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  createConfirmToken(subscriber: {
    id: string;
    email: string;
    consentedAt: Date;
  }): string {
    return this.sign(
      subscriber,
      'newsletter-confirm',
      this.config.newsletter.confirmTtlHours,
    );
  }

  createUnsubscribeToken(subscriber: {
    id: string;
    email: string;
    consentedAt: Date;
  }): string {
    return this.sign(
      subscriber,
      'newsletter-unsubscribe',
      this.config.newsletter.unsubscribeTtlHours,
    );
  }

  confirmUrl(token: string): string {
    return `${this.config.newsletter.apiPublicUrl}/api/v1/newsletter/confirm?token=${encodeURIComponent(token)}`;
  }

  unsubscribeUrl(token: string): string {
    return `${this.config.newsletter.apiPublicUrl}/api/v1/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  verify(
    token: string,
    purpose: NewsletterTokenPurpose,
    expected?: {
      subscriberId?: string;
      email?: string;
      consentVersion?: string;
    },
  ): VerifiedNewsletterToken {
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new InvalidNewsletterTokenError();
    }
    const [encodedPayload, suppliedSignature] = parts;
    const expectedSignature = this.signature(encodedPayload);
    const supplied = Buffer.from(suppliedSignature);
    const expectedBuffer = Buffer.from(expectedSignature);
    if (
      supplied.length !== expectedBuffer.length ||
      !timingSafeEqual(supplied, expectedBuffer)
    ) {
      throw new InvalidNewsletterTokenError();
    }

    let claims: NewsletterTokenClaims;
    try {
      claims = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8'),
      ) as NewsletterTokenClaims;
    } catch {
      throw new InvalidNewsletterTokenError();
    }

    if (!claims || typeof claims !== 'object') {
      throw new InvalidNewsletterTokenError();
    }
    if (
      claims.v !== 1 ||
      claims.purpose !== purpose ||
      typeof claims.sub !== 'string' ||
      typeof claims.email !== 'string' ||
      typeof claims.iat !== 'number' ||
      typeof claims.exp !== 'number' ||
      typeof claims.cv !== 'string'
    ) {
      throw new InvalidNewsletterTokenError();
    }
    const now = Math.floor(Date.now() / 1000);
    if (claims.exp <= now || claims.iat > now + 60) {
      throw new InvalidNewsletterTokenError('Newsletter token has expired.');
    }
    if (expected?.subscriberId && claims.sub !== expected.subscriberId) {
      throw new InvalidNewsletterTokenError();
    }
    if (
      expected?.email &&
      claims.email.toLowerCase() !== expected.email.toLowerCase()
    ) {
      throw new InvalidNewsletterTokenError();
    }
    if (
      expected?.consentVersion !== undefined &&
      claims.cv !== expected.consentVersion
    ) {
      throw new InvalidNewsletterTokenError('Newsletter consent is stale.');
    }
    return claims;
  }

  private sign(
    subscriber: { id: string; email: string; consentedAt: Date },
    purpose: NewsletterTokenPurpose,
    ttlHours: number,
  ): string {
    const now = Math.floor(Date.now() / 1000);
    const claims: NewsletterTokenClaims = {
      v: 1,
      sub: subscriber.id,
      email: subscriber.email.trim().toLowerCase(),
      purpose,
      iat: now,
      exp: now + ttlHours * 3600,
      cv: subscriber.consentedAt.toISOString(),
    };
    const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString(
      'base64url',
    );
    return `${encoded}.${this.signature(encoded)}`;
  }

  private signature(encodedPayload: string): string {
    return createHmac('sha256', this.config.newsletter.tokenSecret)
      .update(encodedPayload)
      .digest('base64url');
  }
}
