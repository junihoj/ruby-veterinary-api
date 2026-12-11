import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface CareDashboardCounts {
  newAppointmentRequests: number;
  intakeAwaitingTriage: number;
  newHistoryUploads: number;
}

/** Focused read model for GET /admin/dashboard (no list-endpoint reuse). */
@Injectable()
export class CareDashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getCounts(): Promise<CareDashboardCounts> {
    const [newAppointmentRequests, intakeAwaitingTriage, newHistoryUploads] =
      await Promise.all([
        this.prisma.appointmentRequest.count({ where: { status: 'received' } }),
        this.prisma.intakeSubmission.count({
          where: { status: { in: ['received', 'in_review'] } },
        }),
        this.prisma.historyUpload.count({ where: { status: 'pending' } }),
      ]);
    return { newAppointmentRequests, intakeAwaitingTriage, newHistoryUploads };
  }
}
