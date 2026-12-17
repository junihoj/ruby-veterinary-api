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
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import {
  AdminRequestArticleImageDto,
  AdminUpdateArticleImageDto,
} from '../application/dto/publishing.requests.dto';
import { ArticleImageDto } from '../application/dto/publishing.responses.dto';
import {
  ArticleImageUploadTicket,
  ArticleMediaService,
} from '../application/services/article-media.service';

/** Owner-local CMS article images (M13) — content:write. */
@Controller('admin/articles')
@ApiTags('Publishing')
@ApiBearerAuth()
@Requires({ permissions: ['content:write'] })
@InvalidatePublicCache('public:publishing:')
export class AdminArticleImagesController {
  constructor(private readonly media: ArticleMediaService) {}

  @Get(':id/images')
  @ApiOperation({
    operationId: 'listAdminArticleImages',
    summary: 'Article images including pending uploads',
  })
  list(@Param('id') id: string): Promise<ArticleImageDto[]> {
    return this.media.list(id);
  }

  @Post(':id/images/request-upload')
  @HttpCode(HttpStatus.CREATED)
  @Audited('content.article-image.request', 'Article')
  @ApiOperation({
    operationId: 'adminRequestArticleImageUpload',
    summary: 'Create a pending image row and presign the upload',
  })
  requestUpload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminRequestArticleImageDto,
  ): Promise<ArticleImageUploadTicket> {
    return this.media.requestUpload(id, body, user.id);
  }

  @Post(':id/images/:imageId/confirm')
  @HttpCode(HttpStatus.OK)
  @Audited('content.article-image.confirm', 'Article')
  @ApiOperation({
    operationId: 'adminConfirmArticleImage',
    summary: 'Validate the uploaded image and mark it ready',
  })
  confirm(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
  ): Promise<ArticleImageDto> {
    return this.media.confirm(id, imageId);
  }

  @Patch(':id/images/:imageId')
  @Audited('content.article-image.update', 'Article')
  @ApiOperation({
    operationId: 'adminUpdateArticleImage',
    summary: 'Update alt text, caption, decorative flag, or order',
  })
  update(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @Body() body: AdminUpdateArticleImageDto,
  ): Promise<ArticleImageDto> {
    return this.media.update(id, imageId, body);
  }

  @Delete(':id/images/:imageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited('content.article-image.remove', 'Article')
  @ApiOperation({
    operationId: 'adminRemoveArticleImage',
    summary: 'Soft-delete the image and its renditions',
  })
  remove(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
  ): Promise<void> {
    return this.media.remove(id, imageId);
  }
}
