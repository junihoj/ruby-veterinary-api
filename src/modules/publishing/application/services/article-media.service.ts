import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { MalwareScannerPort } from '../../../../shared/storage/malware-scanner.port';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import {
  confirmStoredMedia,
  deleteStoredMedia,
  generateMediaKey,
  generateRenditions,
  planRenditions,
} from '../../../../shared/storage/image-inspection';
import {
  ArticleImageRepository,
  ArticleImageRow,
} from '../../infrastructure/repositories/article-image.repository';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';
import {
  AdminRequestArticleImageDto,
  AdminUpdateArticleImageDto,
} from '../dto/publishing.requests.dto';
import { ArticleImageDto } from '../dto/publishing.responses.dto';
import { notFound, unprocessable } from '../errors';

export interface ArticleImageUploadTicket {
  id: string;
  objectKey: string;
  uploadUrl: string;
  expiresIn: number;
}

@Injectable()
export class ArticleMediaService {
  private readonly logger = new Logger(ArticleMediaService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly articles: ArticleRepository,
    private readonly images: ArticleImageRepository,
    private readonly storage: ObjectStoragePort,
    @Optional() private readonly scanner?: MalwareScannerPort,
  ) {}

  async requestUpload(
    articleId: string,
    input: AdminRequestArticleImageDto,
    actorUserId: string,
  ): Promise<ArticleImageUploadTicket> {
    const id = await this.articleIdOrThrow(articleId);
    if (!this.config.media.mimeTypes.includes(input.mimeType)) {
      throw unprocessable(
        'MEDIA_TYPE_NOT_ALLOWED',
        'That image type is not allowed.',
      );
    }
    if (input.byteSize > this.config.media.maxBytes) {
      throw unprocessable('MEDIA_TOO_LARGE', 'That image is too large.');
    }
    const role = input.role ?? 'inline';
    if (role === 'cover') {
      const existingCover = await this.images.findActiveCover(id);
      if (existingCover) {
        await this.images.softDelete(existingCover.id);
        await deleteStoredMedia(this.storage, [
          existingCover.objectKey,
          ...renditionKeys(existingCover.renditions),
        ]);
      }
    }
    const objectKey = generateMediaKey(`content/articles/${id}`);
    const { url, expiresIn } = await this.storage.presignUpload(
      objectKey,
      input.mimeType,
    );
    const row = await this.images.create({
      articleId: id,
      role,
      objectKey,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      widthPx: null,
      heightPx: null,
      checksum: null,
      altText: input.altText?.trim() || null,
      caption: input.caption?.trim() || null,
      decorative: input.decorative ?? false,
      status: 'pending',
      sortOrder: input.sortOrder ?? 0,
      uploadedBy: actorUserId,
    });
    return {
      id: PrefixedId.format('articleImage', row.id),
      objectKey,
      uploadUrl: url,
      expiresIn,
    };
  }

  async confirm(articleId: string, imageId: string): Promise<ArticleImageDto> {
    const row = await this.imageOrThrow(articleId, imageId);
    const media = await confirmStoredMedia(
      this.storage,
      row.objectKey,
      {
        maxBytes: this.config.media.maxBytes,
        maxPixels: 40_000_000,
        allowedMimeTypes: this.config.media.mimeTypes,
      },
      this.scanner,
    );
    const renditions = await this.writeRenditions(row.objectKey);
    const updated = await this.images.update(row.id, {
      mimeType: media.mimeType,
      byteSize: media.sizeBytes,
      widthPx: media.width,
      heightPx: media.height,
      checksum: media.checksum,
      status: 'ready',
      ...(renditions.length > 0 ? { renditions: renditions } : {}),
    });
    return this.toDto(updated);
  }

  async update(
    articleId: string,
    imageId: string,
    input: AdminUpdateArticleImageDto,
  ): Promise<ArticleImageDto> {
    const row = await this.imageOrThrow(articleId, imageId);
    if (
      input.altText !== undefined &&
      !input.altText?.trim() &&
      input.decorative === false
    ) {
      throw unprocessable(
        'MEDIA_ALT_TEXT_REQUIRED',
        'Provide alt text or mark the image decorative.',
      );
    }
    const updated = await this.images.update(row.id, {
      ...(input.altText !== undefined ? { altText: input.altText } : {}),
      ...(input.caption !== undefined ? { caption: input.caption } : {}),
      ...(input.decorative !== undefined
        ? { decorative: input.decorative }
        : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    });
    return this.toDto(updated);
  }

  async remove(articleId: string, imageId: string): Promise<void> {
    const row = await this.imageOrThrow(articleId, imageId);
    await this.images.softDelete(row.id);
    await deleteStoredMedia(this.storage, [
      row.objectKey,
      ...renditionKeys(row.renditions),
    ]);
  }

  async list(articleId: string): Promise<ArticleImageDto[]> {
    const id = await this.articleIdOrThrow(articleId);
    const rows = await this.images.listByArticle(id);
    return Promise.all(rows.map((row) => this.toDto(row)));
  }

  /** Publish gate: every active image must be ready and have alt/decorative. */
  async assertPublishable(articleId: string): Promise<void> {
    const rows = await this.images.listByArticle(articleId);
    for (const row of rows) {
      if (row.status !== 'ready') {
        throw unprocessable(
          'MEDIA_NOT_READY',
          'Confirm every article image upload before publishing.',
        );
      }
      if (!row.decorative && !row.altText?.trim()) {
        throw unprocessable(
          'MEDIA_ALT_TEXT_REQUIRED',
          'Add alt text or mark every article image decorative before publishing.',
        );
      }
    }
  }

  async toDto(row: ArticleImageRow): Promise<ArticleImageDto> {
    const ready = row.status === 'ready';
    return {
      id: PrefixedId.format('articleImage', row.id),
      role: row.role,
      url: ready ? await this.sign(row.objectKey) : null,
      widthPx: row.widthPx,
      heightPx: row.heightPx,
      altText: row.altText,
      caption: row.caption,
      decorative: row.decorative,
      status: row.status,
      sortOrder: row.sortOrder,
      renditions: ready
        ? await Promise.all(
            renditionKeys(row.renditions).map(async (key) => {
              const entry = renditionMeta(row.renditions, key);
              return {
                kind: entry?.kind ?? 'webp',
                url: (await this.sign(key)) ?? '',
                widthPx: entry?.width ?? 0,
                heightPx: entry?.height ?? 0,
              };
            }),
          )
        : [],
    };
  }

  private async sign(key: string): Promise<string | null> {
    try {
      return (await this.storage.presignDownload(key)).url;
    } catch {
      return null;
    }
  }

  private async writeRenditions(objectKey: string) {
    try {
      const buffer = await this.storage.getObject(objectKey);
      const specs = planRenditions(this.config.media, objectKey);
      const generated = await generateRenditions(buffer, specs);
      const stored: Array<{
        kind: string;
        key: string;
        mimeType: string;
        sizeBytes: number;
        width: number;
        height: number;
      }> = [];
      for (const rendition of generated) {
        await this.storage.putObject(
          rendition.key,
          rendition.body,
          rendition.mimeType,
        );
        stored.push({
          kind: rendition.kind,
          key: rendition.key,
          mimeType: rendition.mimeType,
          sizeBytes: rendition.sizeBytes,
          width: rendition.width,
          height: rendition.height,
        });
      }
      return stored;
    } catch (error) {
      this.logger.warn(
        `Article rendition generation failed for ${objectKey}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return [];
    }
  }

  private async articleIdOrThrow(raw: string): Promise<string> {
    const id = PrefixedId.tryAnyToUuid(raw);
    if (!id || !(await this.articles.findAdminById(id))) {
      throw notFound('Article not found.');
    }
    return id;
  }

  private async imageOrThrow(
    articleId: string,
    imageId: string,
  ): Promise<ArticleImageRow> {
    const article = await this.articleIdOrThrow(articleId);
    const id = PrefixedId.tryAnyToUuid(imageId);
    const row = id ? await this.images.findById(id) : null;
    if (!row || row.deletedAt || row.articleId !== article) {
      throw notFound('Image not found.');
    }
    return row;
  }
}

function renditionKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) =>
      typeof entry === 'object' && entry !== null && 'key' in entry
        ? (entry as { key?: unknown }).key
        : null,
    )
    .filter((key): key is string => typeof key === 'string');
}

function renditionMeta(
  value: unknown,
  key: string,
): { kind?: string; width?: number; height?: number } | null {
  if (!Array.isArray(value)) return null;
  for (const entry of value) {
    if (
      typeof entry === 'object' &&
      entry !== null &&
      (entry as { key?: unknown }).key === key
    ) {
      return entry as { kind?: string; width?: number; height?: number };
    }
  }
  return null;
}
