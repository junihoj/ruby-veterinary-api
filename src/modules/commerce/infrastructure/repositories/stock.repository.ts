import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { appendStockMovement } from './stock-ledger';

export interface StockAdjustmentInput {
  variantId: string;
  mode: 'delta' | 'absolute';
  quantity: number;
  reasonCode: string;
  note?: string | null;
  actorUserId?: string | null;
  allowBelowReserved?: boolean;
}

/**
 * `commerce.stock_movements` ledger (M12). Manual adjustments lock the variant
 * row, compute the delta, update on-hand stock, and append the movement in one
 * transaction so concurrent adjustments cannot lose an update.
 */
@Injectable()
export class StockRepository {
  constructor(private readonly prisma: PrismaService) {}

  async adjust(input: StockAdjustmentInput) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{
          id: string;
          stock_quantity: number;
          stock_reserved: number;
        }>
      >`
        SELECT id, stock_quantity, stock_reserved
          FROM commerce.product_variants
         WHERE id = ${input.variantId}::uuid
         FOR UPDATE`;

      const variant = rows[0];
      if (!variant) return null;

      const next =
        input.mode === 'delta'
          ? variant.stock_quantity + input.quantity
          : input.quantity;
      const delta = next - variant.stock_quantity;

      if (next < 0) {
        return { invalid: 'negative' as const, variant };
      }
      if (next < variant.stock_reserved && !input.allowBelowReserved) {
        return { invalid: 'below_reserved' as const, variant };
      }

      const updated = await tx.productVariant.update({
        where: { id: input.variantId },
        data: { stockQuantity: next },
      });
      await appendStockMovement(tx, {
        variantId: input.variantId,
        delta,
        resultingQuantity: next,
        reasonCode: input.reasonCode,
        note: input.note ?? null,
        actorUserId: input.actorUserId ?? null,
      });
      return { invalid: null, variant: updated };
    });
  }

  async listByVariant(variantId: string, limit: number, cursor?: string) {
    return this.prisma.stockMovement.findMany({
      where: { variantId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  /** Used by capture/refund paths that already hold a transaction. */
  async append(
    tx: Prisma.TransactionClient,
    input: {
      variantId: string;
      delta: number;
      resultingQuantity: number;
      reasonCode: string;
      note?: string | null;
      actorUserId?: string | null;
    },
  ): Promise<void> {
    await appendStockMovement(tx, input);
  }
}
