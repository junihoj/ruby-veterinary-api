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
import { toLimit } from '../../../shared/cross-cutting/pagination';
import {
  AdjustVariantStockCommand,
  CreateProductVariantCommand,
  DeactivateVariantCommand,
  ReplaceProductOptionsCommand,
  UpdateVariantCommand,
} from '../application/commands/catalog.commands';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import {
  AdminCreateVariantDto,
  AdminDeactivateVariantDto,
  AdminProductOptionsDto,
  AdminStockAdjustmentDto,
  AdminUpdateVariantDto,
} from '../application/dto/commerce.requests.dto';
import {
  ProductDetailDto,
  ProductVariantDto,
  StockMovementDto,
} from '../application/dto/commerce.responses.dto';
import { ListVariantStockMovementsQuery } from '../application/queries/catalog.queries';

@Controller('admin')
@ApiTags('Catalog')
@ApiBearerAuth()
@InvalidatePublicCache('public:catalog:')
export class AdminProductVariantsController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Post('products/:id/variants')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.variant.create', 'Product')
  @ApiOperation({
    operationId: 'adminCreateProductVariant',
    summary: 'Create a variant (SKU, price, stock, option values)',
  })
  createVariant(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminCreateVariantDto,
  ): Promise<ProductVariantDto> {
    return this.commerce.createProductVariant(
      new CreateProductVariantCommand(id, body, user.id),
    );
  }

  @Patch('variants/:id')
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.variant.update', 'Product')
  @ApiOperation({
    operationId: 'adminUpdateVariant',
    summary: 'Update a variant (price/stock/options/active)',
  })
  updateVariant(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminUpdateVariantDto,
  ): Promise<ProductVariantDto> {
    return this.commerce.updateVariant(
      new UpdateVariantCommand(id, body, user.id),
    );
  }

  @Post('variants/:id/deactivate')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.variant.deactivate', 'Product')
  @ApiOperation({
    operationId: 'adminDeactivateVariant',
    summary: 'Deactivate a variant',
  })
  deactivateVariant(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminDeactivateVariantDto,
  ): Promise<ProductVariantDto> {
    return this.commerce.deactivateVariant(
      new DeactivateVariantCommand(id, body, user.id),
    );
  }

  @Post('variants/:id/stock-adjustments')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.stock.adjust', 'Product')
  @ApiOperation({
    operationId: 'adminAdjustVariantStock',
    summary: 'Delta or absolute stock adjustment (append-only ledger)',
  })
  adjustStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminStockAdjustmentDto,
  ): Promise<{ variant: ProductVariantDto; movement: StockMovementDto }> {
    return this.commerce.adjustVariantStock(
      new AdjustVariantStockCommand(id, body, user.id),
    );
  }

  @Get('variants/:id/stock-movements')
  @Requires({ permissions: ['catalog:write'] })
  @ApiOperation({
    operationId: 'listVariantStockMovements',
    summary: 'Stock movement ledger for a variant',
  })
  async listStockMovements(
    @Param('id') id: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: StockMovementDto[];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const result = await this.commerce.listVariantStockMovements(
      new ListVariantStockMovementsQuery(id, pageLimit, cursor),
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

  @Put('products/:id/options')
  @Requires({ permissions: ['catalog:write'] })
  @Audited('catalog.options.replace', 'Product')
  @ApiOperation({
    operationId: 'adminReplaceProductOptions',
    summary: 'Replace a variable product’s option definitions and values',
  })
  replaceOptions(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminProductOptionsDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.replaceProductOptions(
      new ReplaceProductOptionsCommand(id, body, user.id),
    );
  }
}
