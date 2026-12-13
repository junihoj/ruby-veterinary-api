import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface ClinicRow {
  id: string;
  name: string;
  slug: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  country: string;
  mainPhone: string;
  emergencyPhone: string;
  email: string | null;
  whatsappDisplay: string | null;
  mapUrl: string | null;
  socialLinksJson: unknown;
  timezone: string;
}

/**
 * Clinic repository (content). Single-clinic profile — every query reads
 * the one seeded row. M13 adds admin updates.
 */
@Injectable()
export class ClinicRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findClinic(): Promise<ClinicRow | null> {
    return this.prisma.clinic.findFirst();
  }

  async updateClinic(id: string, data: Record<string, unknown>) {
    return this.prisma.clinic.update({ where: { id }, data });
  }
}
