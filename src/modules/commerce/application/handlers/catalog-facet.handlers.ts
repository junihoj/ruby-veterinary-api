import {
  CommandHandler,
  ICommandHandler,
  QueryHandler,
  IQueryHandler,
} from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { CatalogFacetRepository } from '../../infrastructure/repositories/catalog-facet.repository';
import { ProductRepository } from '../../infrastructure/repositories/product.repository';
import {
  CreateCatalogFacetCommand,
  DeleteCatalogFacetCommand,
  SetProductFacetsCommand,
  UpdateCatalogFacetCommand,
} from '../commands/catalog.commands';
import {
  ListAdminCatalogFacetsQuery,
  ListPublicCatalogFacetsQuery,
} from '../queries/catalog.queries';
import {
  CatalogFacetDto,
  ProductDetailDto,
} from '../dto/commerce.responses.dto';
import { toProductDetail } from '../dto/commerce.mapper';
import { slugify } from '../product-shape';
import { badRequest, notFound, stateConflict } from '../errors';

function toFacetDto(row: {
  id: string;
  facetType: string;
  value: string;
  slug: string;
  sortOrder: number;
  active: boolean;
}): CatalogFacetDto {
  return {
    id: PrefixedId.format('catalogFacet', row.id),
    facetType: row.facetType,
    value: row.value,
    slug: row.slug,
    sortOrder: row.sortOrder,
    active: row.active,
  };
}

@QueryHandler(ListAdminCatalogFacetsQuery)
export class ListAdminCatalogFacetsHandler implements IQueryHandler<ListAdminCatalogFacetsQuery> {
  constructor(private readonly facets: CatalogFacetRepository) {}

  async execute(
    query: ListAdminCatalogFacetsQuery,
  ): Promise<CatalogFacetDto[]> {
    const rows = await this.facets.listAll();
    return rows
      .filter((row) => !query.facetType || row.facetType === query.facetType)
      .map(toFacetDto);
  }
}

@QueryHandler(ListPublicCatalogFacetsQuery)
export class ListPublicCatalogFacetsHandler implements IQueryHandler<ListPublicCatalogFacetsQuery> {
  constructor(private readonly facets: CatalogFacetRepository) {}

  async execute(): Promise<CatalogFacetDto[]> {
    const rows = await this.facets.listActive();
    return rows.map(toFacetDto);
  }
}

@CommandHandler(CreateCatalogFacetCommand)
export class CreateCatalogFacetHandler implements ICommandHandler<CreateCatalogFacetCommand> {
  constructor(private readonly facets: CatalogFacetRepository) {}

  async execute(command: CreateCatalogFacetCommand): Promise<CatalogFacetDto> {
    const slug = command.input.slug ?? slugify(command.input.value);
    if (!slug) throw badRequest('Facet slug is required.');
    if (await this.facets.slugExists(command.input.facetType, slug)) {
      throw stateConflict('FACET_SLUG_TAKEN', 'Facet slug already exists.');
    }
    const row = await this.facets.create({
      facetType: command.input.facetType,
      value: command.input.value,
      slug,
      sortOrder: command.input.sortOrder ?? 0,
      active: command.input.active ?? true,
    });
    return toFacetDto(row);
  }
}

@CommandHandler(UpdateCatalogFacetCommand)
export class UpdateCatalogFacetHandler implements ICommandHandler<UpdateCatalogFacetCommand> {
  constructor(private readonly facets: CatalogFacetRepository) {}

  async execute(command: UpdateCatalogFacetCommand): Promise<CatalogFacetDto> {
    const facetId = PrefixedId.tryAnyToUuid(command.facetId);
    if (!facetId) throw notFound('Facet not found.');
    const existing = await this.facets.findById(facetId);
    if (!existing) throw notFound('Facet not found.');
    if (
      command.input.slug &&
      (await this.facets.slugExists(
        existing.facetType,
        command.input.slug,
        facetId,
      ))
    ) {
      throw stateConflict('FACET_SLUG_TAKEN', 'Facet slug already exists.');
    }
    const row = await this.facets.update(facetId, {
      ...(command.input.value !== undefined
        ? { value: command.input.value }
        : {}),
      ...(command.input.slug !== undefined ? { slug: command.input.slug } : {}),
      ...(command.input.sortOrder !== undefined
        ? { sortOrder: command.input.sortOrder }
        : {}),
      ...(command.input.active !== undefined
        ? { active: command.input.active }
        : {}),
    });
    return toFacetDto(row);
  }
}

@CommandHandler(DeleteCatalogFacetCommand)
export class DeleteCatalogFacetHandler implements ICommandHandler<DeleteCatalogFacetCommand> {
  constructor(private readonly facets: CatalogFacetRepository) {}

  async execute(command: DeleteCatalogFacetCommand): Promise<void> {
    const facetId = PrefixedId.tryAnyToUuid(command.facetId);
    if (!facetId) throw notFound('Facet not found.');
    if (!(await this.facets.findById(facetId))) {
      throw notFound('Facet not found.');
    }
    if ((await this.facets.linkCount(facetId)) > 0) {
      throw stateConflict(
        'FACET_IN_USE',
        'Remove this facet from products before deleting it.',
      );
    }
    await this.facets.delete(facetId);
  }
}

@CommandHandler(SetProductFacetsCommand)
export class SetProductFacetsHandler implements ICommandHandler<SetProductFacetsCommand> {
  constructor(
    private readonly products: ProductRepository,
    private readonly facets: CatalogFacetRepository,
  ) {}

  async execute(command: SetProductFacetsCommand): Promise<ProductDetailDto> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    if (!productId) throw notFound('Product not found.');
    if (!(await this.products.findDetail(productId))) {
      throw notFound('Product not found.');
    }
    const ids: string[] = [];
    for (const raw of command.input.facetIds) {
      const id = PrefixedId.tryAnyToUuid(raw);
      if (!id) throw badRequest('Unknown facet.');
      if (!(await this.facets.findById(id))) {
        throw badRequest('Unknown facet.');
      }
      ids.push(id);
    }
    await this.facets.setProductFacets(productId, ids);
    const refreshed = await this.products.findDetail(productId);
    return toProductDetail(refreshed as never);
  }
}
