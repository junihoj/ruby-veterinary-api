import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface PharmacyDashboardCounts {
  pending: number;
  queried: number;
  oldestPendingAgeSeconds: number | null;
}

export interface PharmacySlaBreach {
  prescriptionRequestId: string;
  orderId: string;
  status: string;
  requestedAt: string;
  ageHours: number;
}

/** Focused pharmacy reads for the dashboard and SLA monitoring scan. */
@Injectable()
export class PharmacyDashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getCounts(): Promise<PharmacyDashboardCounts> {
    const [pending, queried, oldest] = await Promise.all([
      this.prisma.prescriptionRequest.count({ where: { status: 'pending' } }),
      this.prisma.prescriptionRequest.count({ where: { status: 'queried' } }),
      this.prisma.prescriptionRequest.findFirst({
        where: { status: { in: ['pending', 'queried'] } },
        orderBy: { requestedAt: 'asc' },
        select: { requestedAt: true },
      }),
    ]);
    return {
      pending,
      queried,
      oldestPendingAgeSeconds: oldest
        ? Math.max(
            0,
            Math.floor((Date.now() - oldest.requestedAt.getTime()) / 1000),
          )
        : null,
    };
  }

  async listSlaBreaches(hours: number): Promise<PharmacySlaBreach[]> {
    const cutoff = new Date(Date.now() - hours * 3_600_000);
    const rows = await this.prisma.prescriptionRequest.findMany({
      where: {
        status: { in: ['pending', 'queried'] },
        requestedAt: { lt: cutoff },
      },
      orderBy: [{ requestedAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        orderId: true,
        status: true,
        requestedAt: true,
      },
    });
    return rows.map((row) => ({
      prescriptionRequestId: row.id,
      orderId: row.orderId,
      status: row.status,
      requestedAt: row.requestedAt.toISOString(),
      ageHours: Math.floor(
        (Date.now() - row.requestedAt.getTime()) / 3_600_000,
      ),
    }));
  }
}
