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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Public,
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import {
  ConfirmProductMediaCommand,
  PresignMediaUploadCommand,
  RegisterProductMediaCommand,
  RemoveProductMediaCommand,
  RequestProductMediaUploadCommand,
  UpdateProductMediaCommand,
} from '../application/commands/catalog.commands';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import {
  AdminMediaPresignDto,
  AdminProductMediaDto,
  AdminRequestProductMediaDto,
  AdminUpdateProductMediaDto,
} from '../application/dto/commerce.requests.dto';
import {
  MediaUrlDto,
  ProductMediaDto,
} from '../application/dto/commerce.responses.dto';
import { GetMediaUrlQuery } from '../application/queries/catalog.queries';

@Controller('admin')
@ApiTags('Catalog')
@ApiBearerAuth()
@Requires({ permissions: ['catalog:write'] })
@InvalidatePublicCache('public:catalog:')
export class AdminProductMediaController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Post('media/presign')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    operationId: 'adminPresignMediaUpload',
    summary: 'Presign a product image upload',
  })
  presign(
    @Body() body: AdminMediaPresignDto,
  ): Promise<{ objectKey: string; uploadUrl: string; expiresIn: number }> {
    return this.commerce.presignMediaUpload(
      new PresignMediaUploadCommand(body),
    );
  }

  @Post('products/:id/media')
  @HttpCode(HttpStatus.CREATED)
  @Audited('catalog.media.register', 'Product')
  @ApiOperation({
    operationId: 'adminRegisterProductMedia',
    summary: 'Register an uploaded image against a product',
  })
  register(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminProductMediaDto,
  ): Promise<ProductMediaDto> {
    return this.commerce.registerProductMedia(
      new RegisterProductMediaCommand(id, body, user.id),
    );
  }

  @Post('products/:id/media/request-upload')
  @HttpCode(HttpStatus.CREATED)
  @Audited('catalog.media.request-upload', 'Product')
  @ApiOperation({
    operationId: 'adminRequestProductMediaUpload',
    summary: 'Create a pending row and presign the product image upload',
  })
  requestUpload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminRequestProductMediaDto,
  ): Promise<{
    id: string;
    objectKey: string;
    uploadUrl: string;
    expiresIn: number;
  }> {
    return this.commerce.requestProductMediaUpload(
      new RequestProductMediaUploadCommand(id, body, user.id),
    );
  }

  @Post('products/:id/media/:mediaId/confirm')
  @HttpCode(HttpStatus.OK)
  @Audited('catalog.media.confirm', 'Product')
  @ApiOperation({
    operationId: 'adminConfirmProductMedia',
    summary: 'Validate the uploaded product image and mark it ready',
  })
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('mediaId') mediaId: string,
  ): Promise<ProductMediaDto> {
    return this.commerce.confirmProductMedia(
      new ConfirmProductMediaCommand(id, mediaId, user.id),
    );
  }

  @Patch('products/:id/media/:mediaId')
  @Audited('catalog.media.update', 'Product')
  @ApiOperation({
    operationId: 'adminUpdateProductMedia',
    summary: 'Update alt text, order, or primary image',
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('mediaId') mediaId: string,
    @Body() body: AdminUpdateProductMediaDto,
  ): Promise<ProductMediaDto> {
    return this.commerce.updateProductMedia(
      new UpdateProductMediaCommand(id, mediaId, body, user.id),
    );
  }

  @Delete('products/:id/media/:mediaId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited('catalog.media.remove', 'Product')
  @ApiOperation({
    operationId: 'adminRemoveProductMedia',
    summary: 'Soft-delete a product image link',
  })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('mediaId') mediaId: string,
  ): Promise<void> {
    return this.commerce.removeProductMedia(
      new RemoveProductMediaCommand(id, mediaId, user.id),
    );
  }
}

@Controller('media')
@ApiTags('Catalog')
export class MediaController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Get(':id')
  @Public()
  @ApiOperation({
    operationId: 'getMediaUrl',
    summary: 'Short-lived public image URL',
  })
  get(@Param('id') id: string): Promise<MediaUrlDto> {
    return this.commerce.getMediaUrl(new GetMediaUrlQuery(id));
  }
}
