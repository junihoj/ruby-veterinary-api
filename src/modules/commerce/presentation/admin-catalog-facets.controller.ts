import { InvalidatePublicCache } from '../../../shared/cache/public-cache-invalidation';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import {
  CreateCatalogFacetCommand,
  DeleteCatalogFacetCommand,
  SetProductFacetsCommand,
  UpdateCatalogFacetCommand,
} from '../application/commands/catalog.commands';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import {
  AdminCreateFacetDto,
  AdminSetProductFacetsDto,
  AdminUpdateFacetDto,
} from '../application/dto/commerce.requests.dto';
import {
  CatalogFacetDto,
  ProductDetailDto,
} from '../application/dto/commerce.responses.dto';
import { ListAdminCatalogFacetsQuery } from '../application/queries/catalog.queries';

@Controller('admin')
@ApiTags('Catalog')
@ApiBearerAuth()
@Requires({ permissions: ['catalog:write'] })
@InvalidatePublicCache('public:catalog:')
export class AdminCatalogFacetsController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Get('catalog-facets')
  @ApiOperation({
    operationId: 'listAdminCatalogFacets',
    summary: 'List facet definitions',
  })
  list(@Query('facetType') facetType?: string): Promise<CatalogFacetDto[]> {
    return this.commerce.listAdminCatalogFacets(
      new ListAdminCatalogFacetsQuery(facetType),
    );
  }

  @Post('catalog-facets')
  @HttpCode(HttpStatus.CREATED)
  @Audited('catalog.facet.create', 'CatalogFacet')
  @ApiOperation({
    operationId: 'adminCreateCatalogFacet',
    summary: 'Create a facet definition',
  })
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: AdminCreateFacetDto,
  ): Promise<CatalogFacetDto> {
    return this.commerce.createCatalogFacet(
      new CreateCatalogFacetCommand(body, user.id),
    );
  }

  @Patch('catalog-facets/:id')
  @Audited('catalog.facet.update', 'CatalogFacet')
  @ApiOperation({
    operationId: 'adminUpdateCatalogFacet',
    summary: 'Update a facet definition',
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminUpdateFacetDto,
  ): Promise<CatalogFacetDto> {
    return this.commerce.updateCatalogFacet(
      new UpdateCatalogFacetCommand(id, body, user.id),
    );
  }

  @Delete('catalog-facets/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited('catalog.facet.delete', 'CatalogFacet')
  @ApiOperation({
    operationId: 'adminDeleteCatalogFacet',
    summary: 'Delete an unlinked facet definition',
  })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.commerce.deleteCatalogFacet(
      new DeleteCatalogFacetCommand(id, user.id),
    );
  }

  @Put('products/:id/facets')
  @Audited('catalog.product.facets', 'Product')
  @ApiOperation({
    operationId: 'adminSetProductFacets',
    summary: 'Replace a product’s facet values',
  })
  setProductFacets(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminSetProductFacetsDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.setProductFacets(
      new SetProductFacetsCommand(id, body, user.id),
    );
  }
}
