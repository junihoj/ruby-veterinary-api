import { InvalidatePublicCache } from '../../../shared/cache/public-cache-invalidation';
import {
  Controller,
  Delete,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import { Requires } from '../../../shared/cross-cutting/decorators';
import { DeleteCategoryCommand } from '../application/commands/delete-category.command';
import { PublishingFacadePort } from '../application/facades/publishing-facade-port';

/** Staff category deletion / reassignment (M14) — content:delete. */
@Controller('admin/categories')
@ApiTags('Publishing')
@ApiBearerAuth()
@Requires({ permissions: ['content:delete'] })
@InvalidatePublicCache('public:publishing:')
export class AdminCategoriesController {
  constructor(private readonly publishing: PublishingFacadePort) {}

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  @Audited('category.delete', 'Category')
  @ApiOperation({
    operationId: 'deleteCategory',
    summary: 'Delete a category, reassigning its articles when used',
  })
  @ApiNoContentResponse({ description: 'Deleted.' })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED — invalid reassignTo target.',
  })
  @ApiConflictResponse({
    description: 'CATEGORY_IN_USE — used without reassignTo.',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing content:delete.' })
  @ApiNotFoundResponse({
    description: 'RESOURCE_NOT_FOUND — unknown category.',
  })
  delete(
    @Param('id') id: string,
    @Query('reassignTo') reassignTo?: string,
  ): Promise<void> {
    return this.publishing.deleteCategory(
      new DeleteCategoryCommand(id, reassignTo),
    );
  }
}
