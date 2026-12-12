import { Prisma } from '../../../../generated/prisma/client';

export interface StockMovementInput {
  variantId: string;
  delta: number;
  resultingQuantity: number;
  reasonCode: string;
  note?: string | null;
  actorUserId?: string | null;
}

/**
 * Appends one stock-ledger row inside the caller's transaction. The variant's
 * `stock_quantity` must already be updated (or be updated in the same tx) so
 * the ledger and the on-hand figure cannot diverge.
 */
export async function appendStockMovement(
  tx: Prisma.TransactionClient,
  input: StockMovementInput,
): Promise<void> {
  await tx.stockMovement.create({
    data: {
      variantId: input.variantId,
      delta: input.delta,
      resultingQuantity: input.resultingQuantity,
      reasonCode: input.reasonCode,
      note: input.note ?? undefined,
      actorUserId: input.actorUserId ?? undefined,
    },
  });
}
