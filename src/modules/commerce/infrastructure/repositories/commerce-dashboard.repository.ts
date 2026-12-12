import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface CommerceDashboardCounts {
  awaitingPrescription: number;
  awaitingPayment: number;
  awaitingFulfilment: number;
  lowStock: number;
}

export interface LowStockVariant {
  variantId: string;
  productId: string;
  sku: string;
  name: string;
  stockQuantity: number;
  stockReserved: number;
  available: number;
  threshold: number;
}

/**
 * Focused commerce reads for the operations dashboard and low-stock scan.
 * `available` clamps at zero; a variant override wins over the default.
 */
@Injectable()
export class CommerceDashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getCounts(defaultThreshold: number): Promise<CommerceDashboardCounts> {
    const [
      awaitingPrescription,
      awaitingPayment,
      awaitingFulfilment,
      lowStock,
    ] = await Promise.all([
      this.prisma.order.count({ where: { status: 'awaiting_prescription' } }),
      this.prisma.order.count({
        where: { status: { in: ['pending_payment', 'awaiting_payment'] } },
      }),
      this.prisma.order.count({
        where: {
          status: { in: ['paid', 'fulfilling'] },
          fulfilments: { none: { completedAt: { not: null } } },
        },
      }),
      this.countLowStock(defaultThreshold),
    ]);
    return {
      awaitingPrescription,
      awaitingPayment,
      awaitingFulfilment,
      lowStock,
    };
  }

  async countLowStock(defaultThreshold: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count
      FROM commerce.product_variants
      WHERE active = true
        AND GREATEST(stock_quantity - stock_reserved, 0)
            <= COALESCE(low_stock_threshold, ${defaultThreshold})
    `;
    return Number(rows[0]?.count ?? 0);
  }

  async listLowStock(defaultThreshold: number): Promise<LowStockVariant[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        variant_id: string;
        product_id: string;
        sku: string;
        name: string;
        stock_quantity: number;
        stock_reserved: number;
        threshold: number;
      }>
    >`
      SELECT
        v.id AS variant_id,
        v.product_id,
        v.sku,
        v.name,
        v.stock_quantity,
        v.stock_reserved,
        COALESCE(v.low_stock_threshold, ${defaultThreshold}) AS threshold
      FROM commerce.product_variants v
      WHERE v.active = true
        AND GREATEST(v.stock_quantity - v.stock_reserved, 0)
            <= COALESCE(v.low_stock_threshold, ${defaultThreshold})
      ORDER BY v.stock_quantity ASC, v.id ASC
    `;
    return rows.map((row) => ({
      variantId: row.variant_id,
      productId: row.product_id,
      sku: row.sku,
      name: row.name,
      stockQuantity: Number(row.stock_quantity),
      stockReserved: Number(row.stock_reserved),
      available: Math.max(
        0,
        Number(row.stock_quantity) - Number(row.stock_reserved),
      ),
      threshold: Number(row.threshold),
    }));
  }
}
