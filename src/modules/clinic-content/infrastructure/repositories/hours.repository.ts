import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface BusinessHourRow {
  weekday: number;
  opensAt: Date;
  closesAt: Date;
  closed: boolean;
}

export interface HolidayHourRow {
  holidayDate: Date;
  opensAt: Date | null;
  closesAt: Date | null;
  closed: boolean;
}

export interface HourExceptionRow {
  id: string;
  clinicId: string;
  startsOn: Date;
  endsOn: Date;
  opensAt: Date | null;
  closesAt: Date | null;
  closed: boolean;
  label: string | null;
}

/**
 * Hours repository (content) — weekly schedule, legacy holiday rows, and M13
 * date-range exceptions.
 */
@Injectable()
export class HoursRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findStandardHours(): Promise<BusinessHourRow[]> {
    return this.prisma.businessHour.findMany({
      orderBy: { weekday: 'asc' },
    });
  }

  async findHolidayHours(): Promise<HolidayHourRow[]> {
    return this.prisma.holidayHour.findMany({
      orderBy: { holidayDate: 'asc' },
    });
  }

  async findExceptions(): Promise<HourExceptionRow[]> {
    return this.prisma.hourException.findMany({
      orderBy: [{ startsOn: 'asc' }, { endsOn: 'asc' }],
    });
  }

  async findExceptionById(id: string) {
    return this.prisma.hourException.findUnique({ where: { id } });
  }

  async overlappingException(
    clinicId: string,
    startsOn: Date,
    endsOn: Date,
    exceptId?: string,
  ) {
    return this.prisma.hourException.findFirst({
      where: {
        clinicId,
        ...(exceptId ? { id: { not: exceptId } } : {}),
        startsOn: { lte: endsOn },
        endsOn: { gte: startsOn },
      },
      select: { id: true },
    });
  }

  async replaceStandard(
    clinicId: string,
    rows: Array<{
      weekday: number;
      opensAt: Date;
      closesAt: Date;
      closed: boolean;
    }>,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.businessHour.deleteMany({ where: { clinicId } });
      if (rows.length > 0) {
        await tx.businessHour.createMany({
          data: rows.map((row) => ({ clinicId, ...row })),
        });
      }
    });
  }

  async createException(data: {
    clinicId: string;
    startsOn: Date;
    endsOn: Date;
    opensAt: Date | null;
    closesAt: Date | null;
    closed: boolean;
    label: string | null;
  }) {
    return this.prisma.hourException.create({ data });
  }

  async updateException(id: string, data: Record<string, unknown>) {
    return this.prisma.hourException.update({ where: { id }, data });
  }

  async deleteException(id: string): Promise<void> {
    await this.prisma.hourException.delete({ where: { id } });
  }
}
