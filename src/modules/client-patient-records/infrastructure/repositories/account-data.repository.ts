import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

/**
 * Cross-cutting privacy reads/actions owned by Client & Patient Records (M14):
 * data-export section assembly and retention-aware account deletion handling.
 */
@Injectable()
export class ClientAccountDataRepository {
  constructor(private readonly prisma: PrismaService) {}

  async exportByUserId(userId: string) {
    const client = await this.prisma.client.findFirst({
      where: { userId },
      include: {
        pets: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            medicalHistory: {
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            },
          },
        },
      },
    });
    if (!client) return null;
    return {
      client: {
        id: client.id,
        displayName: client.displayName,
        email: client.email,
        phone: client.phone,
        addressLine1: client.addressLine1,
        addressLine2: client.addressLine2,
        city: client.city,
        postalCode: client.postalCode,
        country: client.country,
        preferredContact: client.preferredContact,
        source: client.source,
        status: client.status,
        createdAt: client.createdAt.toISOString(),
        updatedAt: client.updatedAt.toISOString(),
      },
      pets: client.pets
        .filter((pet) => pet.status !== 'deleted')
        .map((pet) => ({
          id: pet.id,
          name: pet.name,
          species: pet.species,
          breed: pet.breed,
          sex: pet.sex,
          neutered: pet.neutered,
          dateOfBirth: pet.dateOfBirth
            ? pet.dateOfBirth.toISOString().slice(0, 10)
            : null,
          weightKg: pet.weightKg === null ? null : Number(pet.weightKg),
          microchipId: pet.microchipId,
          notes: pet.notes,
          status: pet.status,
          createdAt: pet.createdAt.toISOString(),
          updatedAt: pet.updatedAt.toISOString(),
          medicalHistory: pet.medicalHistory.map((record) => ({
            id: record.id,
            title: record.title,
            mimeType: record.mimeType,
            byteSize: record.byteSize,
            source: record.source,
            visitDate: record.visitDate
              ? record.visitDate.toISOString().slice(0, 10)
              : null,
            summary: record.summary,
            createdAt: record.createdAt.toISOString(),
          })),
        })),
    };
  }

  async anonymizeForUser(
    userId: string,
    now = new Date(),
  ): Promise<{ objectKeys: string[] }> {
    const client = await this.prisma.client.findFirst({
      where: { userId },
      include: {
        pets: {
          include: { medicalHistory: true },
        },
      },
    });
    if (!client) return { objectKeys: [] };

    const records = client.pets.flatMap((pet) => pet.medicalHistory);
    const objectKeys = records
      .filter((record) => !record.objectKey.startsWith('deleted/'))
      .map((record) => record.objectKey);

    await this.prisma.$transaction(async (tx) => {
      await tx.client.update({
        where: { id: client.id },
        data: {
          displayName: 'Deleted user',
          email: null,
          phone: 'redacted',
          addressLine1: null,
          addressLine2: null,
          city: null,
          postalCode: null,
          country: null,
          status: 'deleted',
          deletedAt: client.deletedAt ?? now,
        },
      });
      for (const record of records) {
        if (record.objectKey.startsWith('deleted/')) continue;
        await tx.medicalHistoryRecord.update({
          where: { id: record.id },
          data: { objectKey: `deleted/${record.id}` },
        });
      }
    });

    return { objectKeys };
  }
}
