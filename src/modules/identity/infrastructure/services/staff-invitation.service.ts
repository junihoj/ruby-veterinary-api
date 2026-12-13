import { Inject, Injectable } from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';

export interface StaffInvitationToken {
  sub: string;
  jti: string;
  exp: number;
}

export interface IssuedStaffInvitation {
  token: string;
  tokenHash: string;
  jti: string;
  expiresAt: Date;
  url: string;
}

/**
 * Signed, expiring staff invitation tokens (M13). The token is a compact
 * HMAC-SHA256 payload; only its hash and jti are stored. It contains no
 * password and can be re-issued by revoking the stored row.
 */
@Injectable()
export class StaffInvitationService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  issue(userId: string): IssuedStaffInvitation {
    const jti = randomUUID();
    const expiresAt = new Date(
      Date.now() + this.config.staff.invitationTtlHours * 60 * 60 * 1000,
    );
    const payload: StaffInvitationToken = {
      sub: userId,
      jti,
      exp: Math.floor(expiresAt.getTime() / 1000),
    };
    const token = this.sign(payload);
    return {
      token,
      tokenHash: this.hash(token),
      jti,
      expiresAt,
      url: `${this.config.email.appPublicUrl.replace(/\/+$/, '')}/accept-invitation?token=${encodeURIComponent(token)}`,
    };
  }

  verify(token: string): StaffInvitationToken | null {
    const [encoded, signature] = token.split('.');
    if (!encoded || !signature) return null;
    const expected = createHmac('sha256', this.config.staff.invitationSecret)
      .update(encoded)
      .digest('base64url');
    if (!timingSafeEqual(expected, signature)) return null;
    try {
      const payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as StaffInvitationToken;
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.jti !== 'string' ||
        typeof payload.exp !== 'number'
      ) {
        return null;
      }
      if (payload.exp * 1000 <= Date.now()) return null;
      return payload;
    } catch {
      return null;
    }
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private sign(payload: StaffInvitationToken): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const signature = createHmac('sha256', this.config.staff.invitationSecret)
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

/** Used by tests/scripts that only need a random opaque token. */
export function randomStaffToken(): string {
  return randomBytes(32).toString('base64url');
}
