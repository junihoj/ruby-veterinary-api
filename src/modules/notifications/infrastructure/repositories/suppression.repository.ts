import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

@Injectable()
export class SuppressionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async isSuppressed(address: string): Promise<boolean> {
    const row = await this.prisma.suppression.findUnique({
      where: { address: address.toLowerCase() },
      select: { address: true },
    });
    return row !== null;
  }

  async suppress(address: string, reason: string): Promise<void> {
    await this.prisma.suppression.upsert({
      where: { address: address.toLowerCase() },
      update: { reason },
      create: { address: address.toLowerCase(), reason },
    });
  }
}
