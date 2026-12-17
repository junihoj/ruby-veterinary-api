import { InvalidatePublicCache } from '../../../shared/cache/public-cache-invalidation';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import { toLimit } from '../../../shared/cross-cutting/pagination';
import { AdminCreateProductCommand } from '../application/commands/admin-create-product.command';
import { AdminCreateDownloadFileCommand } from '../application/commands/admin-create-download-file.command';
import { AdminUpdateProductCommand } from '../application/commands/admin-update-product.command';
import {
  ArchiveProductCommand,
  PublishProductCommand,
  RestoreProductCommand,
  SubmitProductReviewCommand,
  UnpublishProductCommand,
} from '../application/commands/catalog.commands';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import {
  AdminArchiveProductDto,
  AdminCreateDownloadFileDto,
  AdminCreateProductDto,
  AdminPublishProductDto,
  AdminRestoreProductDto,
  AdminUpdateProductDto,
} from '../application/dto/commerce.requests.dto';
import {
  AdminProductDetailDto,
  AdminProductSummaryDto,
  CatalogSellabilityReportItemDto,
  DownloadFileUploadDto,
  ProductDetailDto,
  PublishProductDto,
} from '../application/dto/commerce.responses.dto';
import {
  CatalogSellabilityReportQuery,
  GetAdminProductQuery,
  ListAdminProductsQuery,
} from '../application/queries/catalog.queries';

/**
 * Admin catalog surface (M12). `catalog:write` maintains drafts; publishing
 * and archiving require `catalog:publish`; restoring requires
 * `catalog:restore`. All writes are audited.
 */
@Controller('admin/products')
@ApiTags('Catalog')
@ApiBearerAuth()
@InvalidatePublicCache('public:catalog:')
export class AdminProductsController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Get()
  @Requires({ permissions: ['catalog:write'] })
  @ApiOperation({
    operationId: 'listAdminProducts',
    summary: 'Staff product list including drafts and blocker counts',
  })
  @ApiOkResponse({ description: 'Products (cursor-paginated).' })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'published', required: false, type: Boolean })
  @ApiQuery({ name: 'hasBlockers', required: false, type: Boolean })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing catalog:write.' })
  async list(
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
    @Query('published') published?: string,
    @Query('hasBlockers') hasBlockers?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: AdminProductSummaryDto[];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const result = await this.commerce.listAdminProducts(
      new ListAdminProductsQuery(
        {
          ...(status ? { status } : {}),
          ...(type ? { type } : {}),
          ...(category ? { category } : {}),
          ...(q ? { q } : {}),
          ...(published !== undefined
            ? { published: published === 'true' }
            : {}),
          ...(hasBlockers !== undefined
            ? { hasBlockers: hasBlockers === 'true' }
            : {}),
        },
        pageLimit,
        cursor,
      ),
    );
    return {
      data: result.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Get('sellability-report')
  @Requires({ permissions: ['catalog:write'] })
  @ApiOperation({
    operationId: 'getCatalogSellabilityReport',
    summary: 'Published products that would fail the current checklist',
  })
  @ApiOkResponse({ description: 'Read-only debt report.' })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing catalog:write.' })
  async sellabilityReport(
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: CatalogSellabilityReportItemDto[];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const result = await this.commerce.catalogSellabilityReport(
      new CatalogSellabilityReportQuery(pageLimit, cursor),
    );
    return {
      data: result.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Get(':id')
  @Requires({ permissions: ['catalog:write'] })
  @ApiOperation({
    operationId: 'getAdminProduct',
    summary: 'Full staff product detail including blockers',
  })
  @ApiOkResponse({ description: 'The product detail.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing catalog:write.' })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND — unknown product.' })
  get(@Param('id') id: string): Promise<AdminProductDetailDto> {
    return this.commerce.getAdminProduct(new GetAdminProductQuery(id));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.product.create', 'Product')
  @ApiOperation({
    operationId: 'adminCreateProduct',
    summary: 'Create a draft product of one of seven shapes',
  })
  @ApiCreatedResponse({ description: 'Created (draft unless published).' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing catalog:write.' })
  createProduct(
    @CurrentUser() _user: AuthUser,
    @Body() body: AdminCreateProductDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.adminCreateProduct(
      new AdminCreateProductCommand(body),
    );
  }

  @Patch(':id')
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.product.update', 'Product')
  @ApiOperation({
    operationId: 'adminUpdateProduct',
    summary: 'Partial product or variant update (stock/price maintenance)',
  })
  @ApiOkResponse({ description: 'Updated product.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing catalog:write.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED.' })
  @ApiNotFoundResponse({
    description: 'RESOURCE_NOT_FOUND — unknown product.',
  })
  updateProduct(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminUpdateProductDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.adminUpdateProduct(
      new AdminUpdateProductCommand(id, body, user.id),
    );
  }

  @Post(':id/download-files')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.download-file.create', 'Product')
  @ApiOperation({
    operationId: 'adminCreateDownloadFile',
    summary: 'Create a downloadable file record + presigned PUT upload URL',
  })
  @ApiCreatedResponse({
    description:
      'File record created; data carries the DownloadFile and a short-lived presigned PUT uploadUrl.',
  })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing catalog:write.' })
  @ApiNotFoundResponse({
    description: 'RESOURCE_NOT_FOUND — unknown product.',
  })
  createDownloadFile(
    @CurrentUser() _user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminCreateDownloadFileDto,
  ): Promise<DownloadFileUploadDto> {
    return this.commerce.adminCreateDownloadFile(
      new AdminCreateDownloadFileCommand(id, body),
    );
  }

  @Post(':id/submit-review')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.product.submit-review', 'Product')
  @ApiOperation({
    operationId: 'adminSubmitProductReview',
    summary: 'Move a draft product into review',
  })
  submitReview(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<AdminProductDetailDto> {
    return this.commerce.submitProductReview(
      new SubmitProductReviewCommand(id, user.id),
    );
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['catalog:publish'] })
  @Audited('catalog.product.publish', 'Product')
  @ApiOperation({
    operationId: 'adminPublishProduct',
    summary: 'Run the sellability checklist and publish',
  })
  @ApiOkResponse({ description: 'Published product.' })
  @ApiConflictResponse({ description: 'INVALID_CATALOG_TRANSITION.' })
  @ApiUnprocessableEntityResponse({
    description: 'PRODUCT_NOT_SELLABLE with blockers.',
  })
  publish(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminPublishProductDto,
  ): Promise<PublishProductDto> {
    return this.commerce.publishProduct(
      new PublishProductCommand(id, body, user.id),
    );
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['catalog:publish'] })
  @Audited('catalog.product.unpublish', 'Product')
  @ApiOperation({
    operationId: 'adminUnpublishProduct',
    summary: 'Unpublish a product (hidden from public reads)',
  })
  unpublish(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<AdminProductDetailDto> {
    return this.commerce.unpublishProduct(
      new UnpublishProductCommand(id, user.id),
    );
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['catalog:publish'] })
  @Audited('catalog.product.archive', 'Product')
  @ApiOperation({
    operationId: 'adminArchiveProduct',
    summary: 'Archive a product (terminal until restored)',
  })
  archive(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminArchiveProductDto,
  ): Promise<AdminProductDetailDto> {
    return this.commerce.archiveProduct(
      new ArchiveProductCommand(id, body, user.id),
    );
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['catalog:restore'] })
  @Audited('catalog.product.restore', 'Product')
  @ApiOperation({
    operationId: 'adminRestoreProduct',
    summary: 'Restore an archived product to draft (admin-only)',
  })
  restore(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminRestoreProductDto,
  ): Promise<AdminProductDetailDto> {
    return this.commerce.restoreProduct(
      new RestoreProductCommand(id, body, user.id),
    );
  }
}
