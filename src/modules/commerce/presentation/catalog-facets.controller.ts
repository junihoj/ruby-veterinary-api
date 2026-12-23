import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../shared/cross-cutting/decorators';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import { CatalogFacetDto } from '../application/dto/commerce.responses.dto';
import { ListPublicCatalogFacetsQuery } from '../application/queries/catalog.queries';

/**
 * Public catalog facet definitions used by the storefront filter rail.
 * Returns active facets only, ordered by facet type, sort order and value.
 */
@Controller('catalog-facets')
@Public()
@ApiTags('Catalog')
export class CatalogFacetsController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({
    operationId: 'listCatalogFacets',
    summary: 'Active catalog facet definitions',
  })
  @ApiOkResponse({
    description:
      'Active facets ordered by facet type, sort order and value (public, CDN-cacheable).',
  })
  list(): Promise<CatalogFacetDto[]> {
    return this.commerce.listPublicCatalogFacets(
      new ListPublicCatalogFacetsQuery(),
    );
  }
}
