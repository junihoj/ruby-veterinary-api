import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

/** Pharmacy privacy reads/actions (M14 export + account deletion). */
@Injectable()
export class PharmacyAccountDataRepository {
  constructor(private readonly prisma: PrismaService) {}

  async exportByUserId(userId: string) {
    const requests = await this.prisma.prescriptionRequest.findMany({
      where: { userId },
      orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
      include: {
        decisions: {
          orderBy: [{ decidedAt: 'asc' }],
          select: {
            id: true,
            decision: true,
            reasonCode: true,
            reasonText: true,
            decidedAt: true,
          },
        },
        responses: {
          orderBy: [{ createdAt: 'asc' }],
          select: { id: true, body: true, createdAt: true },
        },
      },
    });

    return {
      prescriptionRequests: requests.map((request) => ({
        id: request.id,
        orderId: request.orderId,
        petId: request.petId,
        status: request.status,
        ownerNote: request.ownerNote,
        requestedAt: request.requestedAt.toISOString(),
        decidedAt: request.decidedAt?.toISOString() ?? null,
        decisions: request.decisions.map((decision) => ({
          id: decision.id,
          decision: decision.decision,
          reasonCode: decision.reasonCode,
          reasonText: decision.reasonText,
          decidedAt: decision.decidedAt.toISOString(),
        })),
        responses: request.responses.map((response) => ({
          id: response.id,
          body: response.body,
          createdAt: response.createdAt.toISOString(),
        })),
      })),
    };
  }

  /**
   * Clinical/pharmacy records are retained pseudonymously; this context has no
   * contact columns of its own, so no field redaction is required.
   */
  applyDeletion(): Promise<{ retainedRecords: number }> {
    return Promise.resolve({ retainedRecords: 0 });
  }
}
