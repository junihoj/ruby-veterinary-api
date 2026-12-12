import { Inject } from '@nestjs/common';
import {
  CommandHandler,
  ICommandHandler,
  QueryHandler,
  IQueryHandler,
} from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ProductRepository } from '../../infrastructure/repositories/product.repository';
import { StockRepository } from '../../infrastructure/repositories/stock.repository';
import { SellabilityService } from '../sellability.service';
import {
  ArchiveProductCommand,
  PublishProductCommand,
  RestoreProductCommand,
  SubmitProductReviewCommand,
  UnpublishProductCommand,
} from '../commands/catalog.commands';
import {
  CatalogSellabilityReportQuery,
  GetAdminProductQuery,
  ListAdminProductsQuery,
  ListVariantStockMovementsQuery,
} from '../queries/catalog.queries';
import type { PagedResult } from '../facades/commerce-facade-port';
import {
  AdminProductDetailDto,
  AdminProductSummaryDto,
  CatalogSellabilityReportItemDto,
  PublishProductDto,
  StockMovementDto,
} from '../dto/commerce.responses.dto';
import {
  toAdminProductDetail,
  toAdminProductSummary,
  type AdminProductRow,
} from '../dto/catalog-admin.mapper';
import { notFound, productNotSellable, stateConflict } from '../errors';

@QueryHandler(ListAdminProductsQuery)
export class ListAdminProductsHandler implements IQueryHandler<ListAdminProductsQuery> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sellability: SellabilityService,
  ) {}

  async execute(
    query: ListAdminProductsQuery,
  ): Promise<PagedResult<AdminProductSummaryDto>> {
    const rows = await this.products.listAdmin(
      query.filters,
      query.limit,
      query.cursor,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const data = page
      .map((row) => {
        const blockers = this.sellability.evaluate(row);
        return { row, blockers };
      })
      .filter(({ blockers }) =>
        query.filters.hasBlockers === undefined
          ? true
          : query.filters.hasBlockers
            ? blockers.length > 0
            : blockers.length === 0,
      )
      .map(({ row, blockers }) =>
        toAdminProductSummary(row as AdminProductRow, blockers.length),
      );
    return {
      data,
      nextCursor: hasMore ? page[page.length - 1].id : null,
      hasMore,
    };
  }
}

@QueryHandler(GetAdminProductQuery)
export class GetAdminProductHandler implements IQueryHandler<GetAdminProductQuery> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sellability: SellabilityService,
  ) {}

  async execute(query: GetAdminProductQuery): Promise<AdminProductDetailDto> {
    const productId = PrefixedId.tryAnyToUuid(query.productId);
    if (!productId) throw notFound('Product not found.');
    const row = await this.products.findAdminDetail(productId);
    if (!row) throw notFound('Product not found.');
    const blockers = this.sellability.evaluate(row);
    return toAdminProductDetail(row, blockers);
  }
}

@QueryHandler(ListVariantStockMovementsQuery)
export class ListVariantStockMovementsHandler implements IQueryHandler<ListVariantStockMovementsQuery> {
  constructor(private readonly stock: StockRepository) {}

  async execute(
    query: ListVariantStockMovementsQuery,
  ): Promise<PagedResult<StockMovementDto>> {
    const variantId = PrefixedId.tryAnyToUuid(query.variantId);
    if (!variantId) throw notFound('Variant not found.');
    const rows = await this.stock.listByVariant(
      variantId,
      query.limit,
      query.cursor,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      data: page.map((row) => ({
        id: PrefixedId.format('stockMovement', row.id),
        variantId: PrefixedId.format('variant', row.variantId),
        delta: row.delta,
        resultingQuantity: row.resultingQuantity,
        reasonCode: row.reasonCode,
        note: row.note,
        actorUserId: row.actorUserId
          ? PrefixedId.format('user', row.actorUserId)
          : null,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor: hasMore ? page[page.length - 1].id : null,
      hasMore,
    };
  }
}

@QueryHandler(CatalogSellabilityReportQuery)
export class CatalogSellabilityReportHandler implements IQueryHandler<CatalogSellabilityReportQuery> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sellability: SellabilityService,
  ) {}

  async execute(
    query: CatalogSellabilityReportQuery,
  ): Promise<PagedResult<CatalogSellabilityReportItemDto>> {
    const rows = await this.products.findManyForSellability(
      query.limit,
      query.cursor,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const data = page
      .map((row) => ({
        row,
        blockers: this.sellability.evaluate(row as never),
      }))
      .filter(({ blockers }) => blockers.length > 0)
      .map(({ row, blockers }) => ({
        productId: PrefixedId.format('product', row.id),
        name: row.name,
        slug: row.slug,
        catalogStatus: row.catalogStatus,
        blockers,
      }));
    return {
      data,
      nextCursor: hasMore ? page[page.length - 1].id : null,
      hasMore,
    };
  }
}

abstract class ProductTransitionHandler {
  constructor(
    protected readonly products: ProductRepository,
    protected readonly sellability: SellabilityService,
  ) {}

  protected async load(productId: string) {
    const uuid = PrefixedId.tryAnyToUuid(productId);
    if (!uuid) throw notFound('Product not found.');
    const row = await this.products.findAdminDetail(uuid);
    if (!row) throw notFound('Product not found.');
    return row;
  }

  protected async detail(
    productId: string,
    withBlockers = true,
  ): Promise<AdminProductDetailDto> {
    const row = await this.products.findAdminDetail(productId);
    if (!row) throw notFound('Product not found.');
    const blockers = withBlockers ? this.sellability.evaluate(row) : [];
    return toAdminProductDetail(row, blockers);
  }
}

@CommandHandler(SubmitProductReviewCommand)
export class SubmitProductReviewHandler
  extends ProductTransitionHandler
  implements ICommandHandler<SubmitProductReviewCommand>
{
  constructor(products: ProductRepository, sellability: SellabilityService) {
    super(products, sellability);
  }

  async execute(
    command: SubmitProductReviewCommand,
  ): Promise<AdminProductDetailDto> {
    const row = await this.load(command.productId);
    if (row.catalogStatus === 'in_review') {
      return this.detail(row.id, false);
    }
    if (row.catalogStatus !== 'draft') {
      throw stateConflict(
        'INVALID_CATALOG_TRANSITION',
        'Only a draft product can be submitted for review.',
      );
    }
    await this.products.updateCatalog(row.id, {
      catalogStatus: 'in_review',
      published: false,
      reviewRequestedAt: new Date(),
    });
    return this.detail(row.id, false);
  }
}

@CommandHandler(PublishProductCommand)
export class PublishProductHandler
  extends ProductTransitionHandler
  implements ICommandHandler<PublishProductCommand>
{
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    products: ProductRepository,
    sellability: SellabilityService,
  ) {
    super(products, sellability);
  }

  async execute(command: PublishProductCommand): Promise<PublishProductDto> {
    const row = await this.load(command.productId);
    if (row.catalogStatus === 'published') {
      return {
        product: await this.detail(row.id),
        blockers: [],
      };
    }
    if (row.catalogStatus === 'archived') {
      throw stateConflict(
        'INVALID_CATALOG_TRANSITION',
        'Restore an archived product before publishing it.',
      );
    }
    if (this.config.catalog.reviewRequired && row.catalogStatus === 'draft') {
      throw stateConflict(
        'INVALID_CATALOG_TRANSITION',
        'Submit this product for review before publishing.',
      );
    }
    const blockers = this.sellability.evaluate(row);
    if (blockers.length > 0) throw productNotSellable(blockers);

    await this.products.updateCatalog(row.id, {
      catalogStatus: 'published',
      published: true,
      publishedAt: new Date(),
      archivedAt: null,
      reviewRequestedAt: null,
    });
    return {
      product: await this.detail(row.id),
      blockers: [],
    };
  }
}

@CommandHandler(UnpublishProductCommand)
export class UnpublishProductHandler
  extends ProductTransitionHandler
  implements ICommandHandler<UnpublishProductCommand>
{
  constructor(products: ProductRepository, sellability: SellabilityService) {
    super(products, sellability);
  }

  async execute(
    command: UnpublishProductCommand,
  ): Promise<AdminProductDetailDto> {
    const row = await this.load(command.productId);
    if (row.catalogStatus !== 'published') {
      throw stateConflict(
        'INVALID_CATALOG_TRANSITION',
        'Only a published product can be unpublished.',
      );
    }
    await this.products.updateCatalog(row.id, {
      catalogStatus: 'draft',
      published: false,
      publishedAt: null,
    });
    return this.detail(row.id);
  }
}

@CommandHandler(ArchiveProductCommand)
export class ArchiveProductHandler
  extends ProductTransitionHandler
  implements ICommandHandler<ArchiveProductCommand>
{
  constructor(products: ProductRepository, sellability: SellabilityService) {
    super(products, sellability);
  }

  async execute(
    command: ArchiveProductCommand,
  ): Promise<AdminProductDetailDto> {
    const row = await this.load(command.productId);
    if (row.catalogStatus === 'archived') {
      return this.detail(row.id, false);
    }
    await this.products.updateCatalog(row.id, {
      catalogStatus: 'archived',
      published: false,
      archivedAt: new Date(),
    });
    return this.detail(row.id, false);
  }
}

@CommandHandler(RestoreProductCommand)
export class RestoreProductHandler
  extends ProductTransitionHandler
  implements ICommandHandler<RestoreProductCommand>
{
  constructor(products: ProductRepository, sellability: SellabilityService) {
    super(products, sellability);
  }

  async execute(
    command: RestoreProductCommand,
  ): Promise<AdminProductDetailDto> {
    const row = await this.load(command.productId);
    if (row.catalogStatus !== 'archived') {
      throw stateConflict(
        'INVALID_CATALOG_TRANSITION',
        'Only an archived product can be restored.',
      );
    }
    await this.products.updateCatalog(row.id, {
      catalogStatus: 'draft',
      published: false,
      archivedAt: null,
    });
    return this.detail(row.id);
  }
}
