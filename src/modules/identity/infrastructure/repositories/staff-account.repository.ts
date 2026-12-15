import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface StaffAccountRow {
  id: string;
  email: string;
  displayName: string | null;
  phone: string | null;
  status: string;
  tokenVersion: number;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  roles: string[];
}

const includeRoles = { roles: { include: { role: true } } } as const;

@Injectable()
export class StaffAccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    filters: { status?: string; role?: string; q?: string },
    limit: number,
    cursor?: string,
  ): Promise<StaffAccountRow[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        kind: 'staff',
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.role
          ? { roles: { some: { role: { code: filters.role } } } }
          : {}),
        ...(filters.q
          ? {
              OR: [
                { email: { contains: filters.q, mode: 'insensitive' } },
                { displayName: { contains: filters.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: includeRoles,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return rows.map(toRow);
  }

  async findById(id: string): Promise<StaffAccountRow | null> {
    const row = await this.prisma.user.findFirst({
      where: { id, kind: 'staff' },
      include: includeRoles,
    });
    return row ? toRow(row) : null;
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: includeRoles,
    });
  }

  async createInvited(input: {
    email: string;
    displayName: string | null;
    phone: string | null;
    roles: string[];
  }): Promise<StaffAccountRow> {
    const row = await this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash: null,
        displayName: input.displayName,
        phone: input.phone,
        kind: 'staff',
        status: 'invited',
        roles: {
          create: input.roles.map((code) => ({
            grantedAt: new Date(),
            role: { connect: { code } },
          })),
        },
        staffMembership: { create: {} },
      },
      include: includeRoles,
    });
    return toRow(row);
  }

  async update(
    id: string,
    data: {
      displayName?: string | null;
      phone?: string | null;
    },
  ): Promise<StaffAccountRow> {
    const row = await this.prisma.user.update({
      where: { id },
      data,
      include: includeRoles,
    });
    return toRow(row);
  }

  async countActivePracticeManagers(): Promise<number> {
    return this.prisma.user.count({
      where: {
        kind: 'staff',
        status: 'active',
        roles: { some: { role: { code: 'practice_manager' } } },
      },
    });
  }

  async isActivePracticeManager(id: string): Promise<boolean> {
    const row = await this.prisma.user.findFirst({
      where: {
        id,
        kind: 'staff',
        status: 'active',
        roles: { some: { role: { code: 'practice_manager' } } },
      },
      select: { id: true },
    });
    return row !== null;
  }

  /**
   * Grant/revoke roles and bump token_version atomically. The guard checks
   * happen in the handler; this method only persists the role deltas.
   */
  async updateRoles(
    id: string,
    grant: string[],
    revoke: string[],
    actorUserId: string,
  ): Promise<StaffAccountRow> {
    return this.prisma.$transaction(async (tx) => {
      for (const code of revoke) {
        const role = await tx.role.findUnique({ where: { code } });
        if (role) {
          await tx.userRole.deleteMany({
            where: { userId: id, roleId: role.id },
          });
        }
      }
      for (const code of grant) {
        const role = await tx.role.findUnique({ where: { code } });
        if (!role) continue;
        await tx.userRole.upsert({
          where: { userId_roleId: { userId: id, roleId: role.id } },
          update: { grantedAt: new Date(), grantedBy: actorUserId },
          create: {
            userId: id,
            roleId: role.id,
            grantedAt: new Date(),
            grantedBy: actorUserId,
          },
        });
      }
      await tx.user.update({
        where: { id },
        data: { tokenVersion: { increment: 1 } },
      });
      const row = await tx.user.findUniqueOrThrow({
        where: { id },
        include: includeRoles,
      });
      return toRow(row);
    });
  }

  async setStatus(
    id: string,
    status: 'active' | 'suspended',
  ): Promise<StaffAccountRow> {
    const row = await this.prisma.user.update({
      where: { id },
      data: { status, tokenVersion: { increment: 1 } },
      include: includeRoles,
    });
    return toRow(row);
  }

  async setPasswordAndActivate(
    id: string,
    passwordHash: string,
  ): Promise<StaffAccountRow> {
    const row = await this.prisma.user.update({
      where: { id },
      data: {
        passwordHash,
        status: 'active',
        tokenVersion: { increment: 1 },
        emailVerifiedAt: new Date(),
      },
      include: includeRoles,
    });
    return toRow(row);
  }

  /** Creates the first practice manager when none is active (bootstrap). */
  async createBootstrapManager(input: {
    email: string;
    passwordHash: string;
    displayName: string | null;
  }): Promise<StaffAccountRow> {
    const row = await this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        displayName: input.displayName,
        kind: 'staff',
        status: 'active',
        roles: {
          create: {
            grantedAt: new Date(),
            role: { connect: { code: 'practice_manager' } },
          },
        },
        staffMembership: { create: {} },
      },
      include: includeRoles,
    });
    return toRow(row);
  }
}

function toRow(
  row: Prisma.UserGetPayload<{ include: typeof includeRoles }>,
): StaffAccountRow {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    phone: row.phone,
    status: row.status,
    tokenVersion: row.tokenVersion,
    emailVerifiedAt: row.emailVerifiedAt,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
    roles: row.roles.map((link) => link.role.code),
  };
}
