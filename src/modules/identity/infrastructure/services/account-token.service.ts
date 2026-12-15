import { Inject, Injectable } from '@nestjs/common';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';

export type AccountTokenPurpose = 'password_reset' | 'email_verify';

export interface AccountTokenPayload {
  sub: string;
  jti: string;
  exp: number;
  purpose: AccountTokenPurpose;
}

export interface IssuedAccountToken {
  token: string;
  tokenHash: string;
  jti: string;
  expiresAt: Date;
  url: string;
}

/**
 * Signed, expiring single-use account tokens (M14). The compact HMAC-SHA256
 * payload carries a purpose claim so reset and verification tokens cannot be
 * swapped. Only the SHA-256 hash and jti are persisted.
 */
@Injectable()
export class AccountTokenService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  issue(userId: string, purpose: AccountTokenPurpose): IssuedAccountToken {
    const jti = randomUUID();
    const ttlMs =
      purpose === 'password_reset'
        ? this.config.identity.passwordResetTtlMinutes * 60 * 1000
        : this.config.identity.emailVerificationTtlHours * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + ttlMs);
    const payload: AccountTokenPayload = {
      sub: userId,
      jti,
      exp: Math.floor(expiresAt.getTime() / 1000),
      purpose,
    };
    const token = this.sign(payload);
    const base = this.config.email.appPublicUrl.replace(/\/+$/, '');
    const path =
      purpose === 'password_reset' ? '/reset-password' : '/verify-email';
    return {
      token,
      tokenHash: this.hash(token),
      jti,
      expiresAt,
      url: `${base}${path}?token=${encodeURIComponent(token)}`,
    };
  }

  verify(
    token: string,
    expectedPurpose: AccountTokenPurpose,
  ): AccountTokenPayload | null {
    if (typeof token !== 'string' || token.length === 0) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, signature] = parts;
    if (!encoded || !signature) return null;
    const expected = createHmac('sha256', this.config.identity.tokenSecret)
      .update(encoded)
      .digest('base64url');
    if (!timingSafeEqual(expected, signature)) return null;
    try {
      const payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as Partial<AccountTokenPayload>;
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.jti !== 'string' ||
        typeof payload.exp !== 'number' ||
        payload.purpose !== expectedPurpose
      ) {
        return null;
      }
      if (payload.exp * 1000 <= Date.now()) return null;
      return payload as AccountTokenPayload;
    } catch {
      return null;
    }
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private sign(payload: AccountTokenPayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const signature = createHmac('sha256', this.config.identity.tokenSecret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${signature}`;
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left[i] ^ right[i];
  return diff === 0;
}
