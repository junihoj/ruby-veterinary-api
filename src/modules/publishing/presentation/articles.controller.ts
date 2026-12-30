import { InvalidatePublicCache } from '../../../shared/cache/public-cache-invalidation';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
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
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { PublicReadService } from '../../../shared/cache/stale-read.service';
import { toLimit } from '../../../shared/cross-cutting/pagination';
import { envelope } from '../../../shared/cross-cutting/envelope';
import type { Request, Response } from 'express';
import {
  CurrentUser,
  Public,
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import { ArchiveArticleCommand } from '../application/commands/archive-article.command';
import { CreateArticleCommand } from '../application/commands/create-article.command';
import { RestoreArticleCommand } from '../application/commands/restore-article.command';
import { UpdateArticleCommand } from '../application/commands/update-article.command';
import { PublishArticleCommand } from '../application/commands/publish-article.command';
import { UnpublishArticleCommand } from '../application/commands/unpublish-article.command';
import {
  CreateArticleDto,
  UpdateArticleDto,
} from '../application/dto/publishing.requests.dto';
import {
  ArticleDetailDto,
  ArticleSlugRedirectDto,
  ArticleSummaryDto,
} from '../application/dto/publishing.responses.dto';
import { PublishingFacadePort } from '../application/facades/publishing-facade-port';
import { isArticleRedirect } from '../application/handlers/get-article.handler';
import { GetArticleQuery } from '../application/queries/get-article.query';
import { ListArticleRedirectsQuery } from '../application/queries/list-article-redirects.query';
import { ListArticlesQuery } from '../application/queries/list-articles.query';

/** Public blog reads + staff article authoring (publishing.yaml M7). */
@Controller('articles')
@ApiTags('Publishing')
@InvalidatePublicCache('public:publishing:')
export class ArticlesController {
  constructor(
    private readonly publishing: PublishingFacadePort,
    private readonly publicRead: PublicReadService,
  ) {}

  @Get()
  @Public()
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({
    operationId: 'listArticles',
    summary: 'List published articles',
  })
  @ApiOkResponse({ description: 'Published articles, newest first.' })
  @ApiQuery({ name: 'category', required: false, description: 'Category slug' })
  @ApiQuery({ name: 'tag', required: false, description: 'Tag slug' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1–100, default 20',
  })
  @ApiQuery({
    name: 'cursor',
    required: false,
    description: 'art_… page cursor',
  })
  async list(
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<{
    data: ArticleSummaryDto[];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const filters = {
      ...(category ? { category } : {}),
      ...(tag ? { tag } : {}),
    };
    const result = await this.publicRead.serve({
      key: this.publicRead.key('publishing:articles', {
        limit: pageLimit,
        cursor: cursor ?? '',
        ...filters,
      }),
      route: 'GET /articles',
      response: res as Response,
      loader: () =>
        this.publishing.listArticles(
          new ListArticlesQuery(pageLimit, cursor, filters),
        ),
    });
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

  @Get('redirects')
  @Public()
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({
    operationId: 'listArticleRedirects',
    summary: 'Published historical→canonical article slug mappings',
  })
  @ApiOkResponse({ description: 'Deterministic redirect mappings.' })
  listRedirects(
    @Res({ passthrough: true }) res: Response,
  ): Promise<ArticleSlugRedirectDto[]> {
    return this.publicRead.serve({
      key: this.publicRead.key('publishing:article-redirects'),
      route: 'GET /articles/redirects',
      response: res,
      loader: () =>
        this.publishing.listArticleRedirects(new ListArticleRedirectsQuery()),
    });
  }

  @Get(':slug')
  @Public()
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({
    operationId: 'getArticle',
    summary:
      'Article detail; 301 with canonical slug for a historical published slug',
  })
  @ApiOkResponse({ description: 'Published article.' })
  @ApiResponse({
    status: 301,
    description:
      'Historical published slug redirects to the canonical article slug.',
    headers: {
      Location: {
        description: 'Canonical article API path',
        schema: { type: 'string' },
      },
    },
  })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND — unknown slug.' })
  async get(
    @Param('slug') slug: string,
    @Req() req: Request & { requestId?: string },
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.publicRead.serve({
      key: this.publicRead.key('publishing:article', { slug }),
      route: 'GET /articles/:slug',
      response: res,
      shouldCache: (value) => !isArticleRedirect(value),
      loader: () => this.publishing.getArticle(new GetArticleQuery(slug)),
    });
    if (res.getHeader('X-Cache') !== 'stale') {
      res.setHeader('Cache-Control', 'public, max-age=60');
    }
    if (isArticleRedirect(result)) {
      res
        .status(301)
        .location(
          `/api/v1/articles/${encodeURIComponent(result.canonicalSlug)}`,
        )
        .json({ canonicalSlug: result.canonicalSlug });
      return;
    }
    res.status(200).json(envelope(result, req.requestId ?? ''));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'createArticle',
    summary: 'Create article draft',
  })
  @ApiCreatedResponse({ description: 'Draft created.' })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED — unknown reference or duplicate slug.',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing content:write.' })
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateArticleDto,
  ): Promise<ArticleDetailDto> {
    return this.publishing.createArticle(
      new CreateArticleCommand(body, user.id),
    );
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'updateArticle',
    summary: 'Edit article (draft or published)',
  })
  @ApiOkResponse({ description: 'Updated article.' })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED — unknown reference or duplicate slug.',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing content:write.' })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND — unknown article.' })
  update(
    @Param('id') id: string,
    @Body() body: UpdateArticleDto,
  ): Promise<ArticleDetailDto> {
    return this.publishing.updateArticle(new UpdateArticleCommand(id, body));
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @Requires({ permissions: ['content:publish'] })
  @ApiOperation({
    operationId: 'publishArticle',
    summary: 'Publish article; raises ArticlePublished',
  })
  @ApiOkResponse({ description: 'Published (idempotent).' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({
    description: 'STAFF_ONLY — missing content:publish.',
  })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND — unknown article.' })
  publish(@Param('id') id: string): Promise<ArticleDetailDto> {
    return this.publishing.publishArticle(new PublishArticleCommand(id));
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @Requires({ permissions: ['content:publish'] })
  @ApiOperation({
    operationId: 'unpublishArticle',
    summary: 'Move a published article back to draft',
  })
  @ApiOkResponse({ description: 'Unpublished (idempotent).' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({
    description: 'STAFF_ONLY - missing content:publish.',
  })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND - unknown article.' })
  unpublish(@Param('id') id: string): Promise<ArticleDetailDto> {
    return this.publishing.unpublishArticle(new UnpublishArticleCommand(id));
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @Requires({ permissions: ['content:publish'] })
  @ApiOperation({
    operationId: 'archiveArticle',
    summary: 'Archive an article (idempotent); leaves public reads',
  })
  @ApiOkResponse({ description: 'Archived (idempotent).' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({
    description: 'STAFF_ONLY - missing content:publish.',
  })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND - unknown article.' })
  archive(@Param('id') id: string): Promise<ArticleDetailDto> {
    return this.publishing.archiveArticle(new ArchiveArticleCommand(id));
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @Requires({ permissions: ['content:publish'] })
  @ApiOperation({
    operationId: 'restoreArticle',
    summary: 'Restore an archived article to draft (never auto-publishes)',
  })
  @ApiOkResponse({ description: 'Restored to draft (idempotent on draft).' })
  @ApiConflictResponse({
    description: 'STATE_CONFLICT - a published article cannot be restored.',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({
    description: 'STAFF_ONLY - missing content:publish.',
  })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND - unknown article.' })
  restore(@Param('id') id: string): Promise<ArticleDetailDto> {
    return this.publishing.restoreArticle(new RestoreArticleCommand(id));
  }
}
