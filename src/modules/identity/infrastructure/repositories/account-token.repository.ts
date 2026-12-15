import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface AccountTokenRow {
  id: string;
  userId: string;
  tokenHash: string;
  jti: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface CreateAccountTokenInput {
  userId: string;
  tokenHash: string;
  jti: string;
  expiresAt: Date;
}

/** Hashed, single-use password reset tokens (identity.password_reset_tokens). */
@Injectable()
export class PasswordResetTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    input: CreateAccountTokenInput,
    tx?: Prisma.TransactionClient,
  ): Promise<AccountTokenRow> {
    return (tx ?? this.prisma).passwordResetToken.create({ data: input });
  }

  async findByTokenHash(
    tokenHash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<AccountTokenRow | null> {
    return (tx ?? this.prisma).passwordResetToken.findUnique({
      where: { tokenHash },
    });
  }

  async invalidateActiveForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
    now = new Date(),
  ): Promise<number> {
    const result = await (tx ?? this.prisma).passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    });
    return result.count;
  }

  async consume(
    id: string,
    now = new Date(),
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const result = await (tx ?? this.prisma).passwordResetToken.updateMany({
      where: { id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    return result.count === 1;
  }

  async deleteExpired(now = new Date()): Promise<number> {
    const result = await this.prisma.passwordResetToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }],
      },
    });
    return result.count;
  }
}

/** Hashed, single-use email verification tokens (identity.email_verification_tokens). */
@Injectable()
export class EmailVerificationTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    input: CreateAccountTokenInput,
    tx?: Prisma.TransactionClient,
  ): Promise<AccountTokenRow> {
    return (tx ?? this.prisma).emailVerificationToken.create({ data: input });
  }

  async findByTokenHash(
    tokenHash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<AccountTokenRow | null> {
    return (tx ?? this.prisma).emailVerificationToken.findUnique({
      where: { tokenHash },
    });
  }

  async invalidateActiveForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
    now = new Date(),
  ): Promise<number> {
    const result = await (tx ?? this.prisma).emailVerificationToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    });
    return result.count;
  }

  async consume(
    id: string,
    now = new Date(),
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const result = await (tx ?? this.prisma).emailVerificationToken.updateMany({
      where: { id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    return result.count === 1;
  }

  async deleteExpired(now = new Date()): Promise<number> {
    const result = await this.prisma.emailVerificationToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }],
      },
    });
    return result.count;
  }
}
