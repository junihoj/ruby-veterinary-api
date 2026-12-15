import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface UserWithRoles {
  id: string;
  email: string;
  passwordHash: string | null;
  displayName: string | null;
  phone: string | null;
  kind: 'client' | 'staff';
  status: 'active' | 'invited' | 'suspended' | 'deleted';
  tokenVersion: number;
  emailVerifiedAt: Date | null;
  createdAt: Date;
  lastLoginAt: Date | null;
  roles: string[];
}

const includeRoles = { roles: { include: { role: true } } } as const;

/**
 * User repository (identity). The only place outside this class that may
 * import prisma.* for identity users (ESLint boundary, A15).
 */
@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(
    email: string,
    tx?: Prisma.TransactionClient,
  ): Promise<UserWithRoles | null> {
    const user = await (tx ?? this.prisma).user.findUnique({
      where: { email: email.toLowerCase() },
      include: includeRoles,
    });
    return user ? this.toWithRoles(user) : null;
  }

  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<UserWithRoles | null> {
    const user = await (tx ?? this.prisma).user.findUnique({
      where: { id },
      include: includeRoles,
    });
    return user ? this.toWithRoles(user) : null;
  }

  async create(
    data: {
      email: string;
      passwordHash: string;
      displayName?: string;
      phone?: string;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<UserWithRoles> {
    const user = await (tx ?? this.prisma).user.create({
      data: {
        email: data.email.toLowerCase(),
        passwordHash: data.passwordHash,
        displayName: data.displayName ?? null,
        phone: data.phone ?? null,
        kind: 'client',
        status: 'active',
        roles: {
          create: {
            role: { connect: { code: 'client' } },
            grantedAt: new Date(),
          },
        },
      },
      include: includeRoles,
    });
    return this.toWithRoles(user);
  }

  async updateLastLogin(id: string): Promise<void> {
    await this.prisma.user.update({
      where: { id },
      data: { lastLoginAt: new Date() },
    });
  }

  async markEmailVerified(
    id: string,
    tx?: Prisma.TransactionClient,
    now = new Date(),
  ): Promise<UserWithRoles> {
    const user = await (tx ?? this.prisma).user.update({
      where: { id },
      data: { emailVerifiedAt: now },
      include: includeRoles,
    });
    return this.toWithRoles(user);
  }

  async updatePassword(
    id: string,
    passwordHash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<UserWithRoles> {
    const user = await (tx ?? this.prisma).user.update({
      where: { id },
      data: { passwordHash, tokenVersion: { increment: 1 } },
      include: includeRoles,
    });
    return this.toWithRoles(user);
  }

  async disableForDeletion(
    id: string,
    tx?: Prisma.TransactionClient,
    now = new Date(),
  ): Promise<UserWithRoles> {
    const user = await (tx ?? this.prisma).user.update({
      where: { id },
      data: {
        status: 'deleted',
        deletedAt: now,
        passwordHash: null,
        displayName: null,
        phone: null,
        tokenVersion: { increment: 1 },
      },
      include: includeRoles,
    });
    return this.toWithRoles(user);
  }

  async update(
    id: string,
    data: Prisma.UserUpdateInput,
    tx?: Prisma.TransactionClient,
  ): Promise<UserWithRoles> {
    const user = await (tx ?? this.prisma).user.update({
      where: { id },
      data,
      include: includeRoles,
    });
    return this.toWithRoles(user);
  }

  private toWithRoles(
    user: Prisma.UserGetPayload<{ include: typeof includeRoles }>,
  ): UserWithRoles {
    return {
      id: user.id,
      email: user.email,
      passwordHash: user.passwordHash,
      displayName: user.displayName,
      phone: user.phone,
      kind: user.kind as 'client' | 'staff',
      status: user.status as 'active' | 'invited' | 'suspended' | 'deleted',
      tokenVersion: user.tokenVersion,
      emailVerifiedAt: user.emailVerifiedAt,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      roles: user.roles.map((ur) => ur.role.code),
    };
  }
}
