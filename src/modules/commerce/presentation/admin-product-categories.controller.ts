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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import { Public, Requires } from '../../../shared/cross-cutting/decorators';
import { CurrentUser } from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import {
  CreateProductCategoryCommand,
  DeleteProductCategoryCommand,
  UpdateProductCategoryCommand,
} from '../application/commands/catalog.commands';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import {
  AdminCreateCategoryDto,
  AdminDeleteCategoryDto,
  AdminUpdateCategoryDto,
} from '../application/dto/commerce.requests.dto';
import {
  AdminProductCategoryDto,
  ProductCategoryTreeNodeDto,
} from '../application/dto/commerce.responses.dto';
import {
  ListAdminProductCategoriesQuery,
  ListProductCategoriesQuery,
} from '../application/queries/catalog.queries';

@Controller('product-categories')
@ApiTags('Catalog')
export class ProductCategoriesController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Get()
  @Public()
  @ApiOperation({
    operationId: 'listProductCategories',
    summary: 'Public category tree with published product counts',
  })
  list(
    @Query('hideEmpty') hideEmpty?: string,
  ): Promise<ProductCategoryTreeNodeDto[]> {
    return this.commerce.listProductCategories(
      new ListProductCategoriesQuery(hideEmpty === 'true'),
    );
  }
}

@Controller('admin/product-categories')
@ApiTags('Catalog')
@ApiBearerAuth()
@Requires({ permissions: ['catalog:write'] })
@InvalidatePublicCache('public:catalog:')
export class AdminProductCategoriesController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Get()
  @ApiOperation({
    operationId: 'listAdminProductCategories',
    summary: 'Admin category tree including empty/draft categories',
  })
  list(): Promise<AdminProductCategoryDto[]> {
    return this.commerce.listAdminProductCategories(
      new ListAdminProductCategoriesQuery(),
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Audited('catalog.category.create', 'ProductCategory')
  @ApiOperation({
    operationId: 'adminCreateProductCategory',
    summary: 'Create a category',
  })
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: AdminCreateCategoryDto,
  ): Promise<AdminProductCategoryDto> {
    return this.commerce.createProductCategory(
      new CreateProductCategoryCommand(body, user.id),
    );
  }

  @Patch(':id')
  @Audited('catalog.category.update', 'ProductCategory')
  @ApiOperation({
    operationId: 'adminUpdateProductCategory',
    summary: 'Update a category or move it in the tree',
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminUpdateCategoryDto,
  ): Promise<AdminProductCategoryDto> {
    return this.commerce.updateProductCategory(
      new UpdateProductCategoryCommand(id, body, user.id),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited('catalog.category.delete', 'ProductCategory')
  @ApiOperation({
    operationId: 'adminDeleteProductCategory',
    summary: 'Delete an empty category or reassign its contents',
  })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminDeleteCategoryDto,
  ): Promise<void> {
    return this.commerce.deleteProductCategory(
      new DeleteProductCategoryCommand(id, body ?? {}, user.id),
    );
  }
}
