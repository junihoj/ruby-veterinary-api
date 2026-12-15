import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

/** CareCoordination privacy reads/actions (M14 export + account deletion). */
@Injectable()
export class CareCoordinationAccountDataRepository {
  constructor(private readonly prisma: PrismaService) {}

  async exportByUserId(userId: string) {
    const [appointments, submissions] = await Promise.all([
      this.prisma.appointmentRequest.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          uploads: {
            select: {
              id: true,
              originalFilename: true,
              mimeType: true,
              byteSize: true,
              status: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.intakeSubmission.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          uploads: {
            select: {
              id: true,
              originalFilename: true,
              mimeType: true,
              byteSize: true,
              status: true,
              createdAt: true,
            },
          },
        },
      }),
    ]);

    return {
      appointmentRequests: appointments.map((row) => ({
        id: row.id,
        contactName: row.contactName,
        contactPhone: row.contactPhone,
        contactEmail: row.contactEmail,
        petName: row.petName,
        petSpecies: row.petSpecies,
        reason: row.reason,
        preferredWindowStart: row.preferredWindowStart?.toISOString() ?? null,
        preferredWindowEnd: row.preferredWindowEnd?.toISOString() ?? null,
        urgency: row.urgency,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        uploads: row.uploads.map((upload) => ({
          id: upload.id,
          originalFilename: upload.originalFilename,
          mimeType: upload.mimeType,
          byteSize: upload.byteSize,
          status: upload.status,
          createdAt: upload.createdAt.toISOString(),
        })),
      })),
      intakeSubmissions: submissions.map((row) => ({
        id: row.id,
        contactName: row.contactName,
        contactPhone: row.contactPhone,
        contactEmail: row.contactEmail,
        addressLine1: row.addressLine1,
        addressLine2: row.addressLine2,
        city: row.city,
        postalCode: row.postalCode,
        country: row.country,
        existingClient: row.existingClient,
        notes: row.notes,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        uploads: row.uploads.map((upload) => ({
          id: upload.id,
          originalFilename: upload.originalFilename,
          mimeType: upload.mimeType,
          byteSize: upload.byteSize,
          status: upload.status,
          createdAt: upload.createdAt.toISOString(),
        })),
      })),
    };
  }

  async redactForUser(
    userId: string,
    now = new Date(),
  ): Promise<{ objectKeys: string[] }> {
    const uploads = await this.prisma.historyUpload.findMany({
      where: {
        OR: [
          { uploadedByUserId: userId },
          { appointmentRequest: { userId } },
          { intakeSubmission: { userId } },
        ],
      },
      select: { id: true, objectKey: true },
    });
    const objectKeys = uploads
      .filter((upload) => !upload.objectKey.startsWith('deleted/'))
      .map((upload) => upload.objectKey);

    await this.prisma.$transaction(async (tx) => {
      const redacted = {
        contactName: 'Deleted user',
        contactPhone: 'redacted',
        contactEmail: 'deleted-user@example.invalid',
      };
      await tx.appointmentRequest.updateMany({
        where: { userId },
        data: redacted,
      });
      await tx.intakeSubmission.updateMany({
        where: { userId },
        data: {
          ...redacted,
          addressLine1: null,
          addressLine2: null,
          city: null,
          postalCode: null,
          country: null,
          notes: null,
        },
      });
      for (const upload of uploads) {
        if (upload.objectKey.startsWith('deleted/')) continue;
        await tx.historyUpload.update({
          where: { id: upload.id },
          data: {
            objectKey: `deleted/${upload.id}`,
            status: 'rejected',
            rejectionReason: 'Account deletion requested.',
          },
        });
      }
    });

    // Keep `now` unused in the data transform; retained for interface symmetry.
    void now;
    return { objectKeys };
  }
}
