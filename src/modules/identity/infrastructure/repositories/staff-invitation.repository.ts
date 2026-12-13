import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface StaffInvitationRow {
  id: string;
  userId: string;
  tokenHash: string;
  jti: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  createdBy: string | null;
  createdAt: Date;
}

@Injectable()
export class StaffInvitationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: {
    userId: string;
    tokenHash: string;
    jti: string;
    expiresAt: Date;
    createdBy: string | null;
  }): Promise<StaffInvitationRow> {
    return this.prisma.staffInvitation.create({ data: input });
  }

  async findByTokenHash(tokenHash: string): Promise<StaffInvitationRow | null> {
    return this.prisma.staffInvitation.findUnique({ where: { tokenHash } });
  }

  async markUsed(id: string): Promise<void> {
    await this.prisma.staffInvitation.update({
      where: { id },
      data: { usedAt: new Date() },
    });
  }

  async revokeActiveForUser(userId: string): Promise<void> {
    await this.prisma.staffInvitation.updateMany({
      where: { userId, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
