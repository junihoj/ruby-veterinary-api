import { randomUUID } from 'node:crypto';
import { Inject, Logger, Optional } from '@nestjs/common';
import {
  CommandHandler,
  ICommandHandler,
  QueryHandler,
  IQueryHandler,
} from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { MalwareScannerPort } from '../../../../shared/storage/malware-scanner.port';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import {
  confirmStoredMedia,
  deleteStoredMedia,
  generateRenditions,
  planRenditions,
} from '../../../../shared/storage/image-inspection';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ProductMediaRepository } from '../../infrastructure/repositories/product-media.repository';
import { ProductRepository } from '../../infrastructure/repositories/product.repository';
import {
  ConfirmProductMediaCommand,
  PresignMediaUploadCommand,
  RegisterProductMediaCommand,
  RemoveProductMediaCommand,
  RequestProductMediaUploadCommand,
  UpdateProductMediaCommand,
} from '../commands/catalog.commands';
import { GetMediaUrlQuery } from '../queries/catalog.queries';
import { MediaUrlDto, ProductMediaDto } from '../dto/commerce.responses.dto';
import { toProductMediaDto } from '../dto/commerce.mapper';
import { badRequest, notFound, stateConflict, unprocessable } from '../errors';

interface UploadTicket {
  id: string;
  objectKey: string;
  uploadUrl: string;
  expiresIn: number;
}

@CommandHandler(PresignMediaUploadCommand)
export class PresignMediaUploadHandler implements ICommandHandler<PresignMediaUploadCommand> {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly storage: ObjectStoragePort,
  ) {}

  async execute(command: PresignMediaUploadCommand): Promise<{
    objectKey: string;
    uploadUrl: string;
    expiresIn: number;
  }> {
    const { fileName, mimeType, byteSize } = command.input;
    if (!this.config.media.mimeTypes.includes(mimeType)) {
      throw unprocessable(
        'MEDIA_TYPE_NOT_ALLOWED',
        'That file type is not allowed for product images.',
      );
    }
    if (byteSize > this.config.media.maxBytes) {
      throw unprocessable(
        'MEDIA_TOO_LARGE',
        'That image is larger than the allowed upload size.',
      );
    }
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-80);
    const objectKey = `products/media/${randomUUID()}-${safeName}`;
    const { url, expiresIn } = await this.storage.presignUpload(
      objectKey,
      mimeType,
    );
    return { objectKey, uploadUrl: url, expiresIn };
  }
}

@CommandHandler(RequestProductMediaUploadCommand)
export class RequestProductMediaUploadHandler implements ICommandHandler<RequestProductMediaUploadCommand> {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly products: ProductRepository,
    private readonly media: ProductMediaRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async execute(
    command: RequestProductMediaUploadCommand,
  ): Promise<UploadTicket> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    if (!productId || !(await this.products.findDetail(productId))) {
      throw notFound('Product not found.');
    }
    const input = command.input;
    if (!this.config.media.mimeTypes.includes(input.mimeType)) {
      throw unprocessable(
        'MEDIA_TYPE_NOT_ALLOWED',
        'That file type is not allowed for product images.',
      );
    }
    if (input.byteSize > this.config.media.maxBytes) {
      throw unprocessable(
        'MEDIA_TOO_LARGE',
        'That image is larger than the allowed upload size.',
      );
    }
    const objectKey = `products/media/${productId}/${randomUUID()}/original`;
    const { url, expiresIn } = await this.storage.presignUpload(
      objectKey,
      input.mimeType,
    );
    const row = await this.media.create({
      productId,
      objectKey,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      widthPx: null,
      heightPx: null,
      altText: input.altText?.trim() || null,
      decorative: input.decorative ?? false,
      status: 'pending',
      sortOrder: input.sortOrder ?? 0,
      isPrimary: input.isPrimary ?? false,
      uploadedBy: command.actorUserId,
    });
    return {
      id: PrefixedId.format('productMedia', row.id),
      objectKey,
      uploadUrl: url,
      expiresIn,
    };
  }
}

@CommandHandler(ConfirmProductMediaCommand)
export class ConfirmProductMediaHandler implements ICommandHandler<ConfirmProductMediaCommand> {
  private readonly logger = new Logger(ConfirmProductMediaHandler.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly media: ProductMediaRepository,
    private readonly storage: ObjectStoragePort,
    @Optional() private readonly scanner?: MalwareScannerPort,
  ) {}

  async execute(command: ConfirmProductMediaCommand): Promise<ProductMediaDto> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    const mediaId = PrefixedId.tryAnyToUuid(command.mediaId);
    if (!productId || !mediaId) throw notFound('Image not found.');
    const existing = await this.media.findById(mediaId);
    if (!existing || existing.deletedAt || existing.productId !== productId) {
      throw notFound('Image not found.');
    }
    const confirmed = await confirmStoredMedia(
      this.storage,
      existing.objectKey,
      {
        maxBytes: this.config.media.maxBytes,
        maxPixels: 40_000_000,
        allowedMimeTypes: this.config.media.mimeTypes,
      },
      this.scanner,
    );
    const renditions = await this.writeRenditions(
      existing.objectKey,
      confirmed.sizeBytes,
    );
    const updated = await this.media.update(mediaId, {
      status: 'ready',
      mimeType: confirmed.mimeType,
      byteSize: confirmed.sizeBytes,
      widthPx: confirmed.width,
      heightPx: confirmed.height,
      checksum: confirmed.checksum,
      ...(renditions.length > 0 ? { renditions: renditions } : {}),
    });
    if (!updated) throw notFound('Image not found.');
    return toProductMediaDto(updated);
  }

  private async writeRenditions(objectKey: string, sizeBytes: number) {
    if (sizeBytes === 0) return [];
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
        `Product rendition generation failed for ${objectKey}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return [];
    }
  }
}

@CommandHandler(RegisterProductMediaCommand)
export class RegisterProductMediaHandler implements ICommandHandler<RegisterProductMediaCommand> {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly products: ProductRepository,
    private readonly media: ProductMediaRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async execute(
    command: RegisterProductMediaCommand,
  ): Promise<ProductMediaDto> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    if (!productId) throw notFound('Product not found.');
    if (!(await this.products.findDetail(productId))) {
      throw notFound('Product not found.');
    }
    const input = command.input;
    if (!input.altText?.trim()) {
      throw unprocessable(
        'MEDIA_ALT_TEXT_REQUIRED',
        'Alt text is required for product images.',
      );
    }
    if (!this.config.media.mimeTypes.includes(input.mimeType)) {
      throw unprocessable(
        'MEDIA_TYPE_NOT_ALLOWED',
        'That file type is not allowed for product images.',
      );
    }
    if (input.byteSize > this.config.media.maxBytes) {
      throw unprocessable(
        'MEDIA_TOO_LARGE',
        'That image is larger than the allowed upload size.',
      );
    }
    if (await this.media.findByObjectKey(productId, input.objectKey)) {
      throw stateConflict(
        'MEDIA_ALREADY_REGISTERED',
        'That image is already linked to this product.',
      );
    }
    if (!(await this.storage.exists(input.objectKey))) {
      throw unprocessable(
        'MEDIA_NOT_UPLOADED',
        'Upload the image before registering it.',
      );
    }
    const row = await this.media.create({
      productId,
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      widthPx: input.widthPx ?? null,
      heightPx: input.heightPx ?? null,
      altText: input.altText.trim(),
      status: 'ready',
      sortOrder: input.sortOrder ?? 0,
      isPrimary: input.isPrimary ?? false,
      uploadedBy: command.actorUserId,
    });
    return toProductMediaDto(row);
  }
}

@CommandHandler(UpdateProductMediaCommand)
export class UpdateProductMediaHandler implements ICommandHandler<UpdateProductMediaCommand> {
  constructor(
    private readonly products: ProductRepository,
    private readonly media: ProductMediaRepository,
  ) {}

  async execute(command: UpdateProductMediaCommand): Promise<ProductMediaDto> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    const mediaId = PrefixedId.tryAnyToUuid(command.mediaId);
    if (!productId || !mediaId) throw notFound('Image not found.');
    void this.products;
    const existing = await this.media.findById(mediaId);
    if (!existing || existing.deletedAt || existing.productId !== productId) {
      throw notFound('Image not found.');
    }
    if (command.input.altText !== undefined && !command.input.altText.trim()) {
      throw unprocessable(
        'MEDIA_ALT_TEXT_REQUIRED',
        'Alt text is required for product images.',
      );
    }
    const updated = await this.media.update(mediaId, {
      ...(command.input.altText !== undefined
        ? { altText: command.input.altText.trim() }
        : {}),
      ...(command.input.decorative !== undefined
        ? { decorative: command.input.decorative }
        : {}),
      ...(command.input.sortOrder !== undefined
        ? { sortOrder: command.input.sortOrder }
        : {}),
      ...(command.input.isPrimary !== undefined
        ? { isPrimary: command.input.isPrimary }
        : {}),
    });
    if (!updated) throw notFound('Image not found.');
    return toProductMediaDto(updated);
  }
}

@CommandHandler(RemoveProductMediaCommand)
export class RemoveProductMediaHandler implements ICommandHandler<RemoveProductMediaCommand> {
  constructor(
    private readonly media: ProductMediaRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async execute(command: RemoveProductMediaCommand): Promise<void> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    const mediaId = PrefixedId.tryAnyToUuid(command.mediaId);
    if (!productId || !mediaId) throw notFound('Image not found.');
    const existing = await this.media.findById(mediaId);
    if (!existing || existing.deletedAt || existing.productId !== productId) {
      throw notFound('Image not found.');
    }
    await this.media.softDelete(mediaId);
    await deleteStoredMedia(this.storage, [
      existing.objectKey,
      ...renditionKeys(existing.renditions),
    ]);
  }
}

@QueryHandler(GetMediaUrlQuery)
export class GetMediaUrlHandler implements IQueryHandler<GetMediaUrlQuery> {
  constructor(
    private readonly media: ProductMediaRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async execute(query: GetMediaUrlQuery): Promise<MediaUrlDto> {
    const mediaId = PrefixedId.tryAnyToUuid(query.mediaId);
    const row = mediaId ? await this.media.findPublicById(mediaId) : null;
    if (!row) throw notFound('Image not found.');
    const { url, expiresIn } = await this.storage.presignDownload(
      row.objectKey,
    );
    return { url, expiresIn };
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

export function assertMediaAltText(value: string | undefined): void {
  if (value !== undefined && !value.trim()) {
    throw badRequest('Alt text cannot be blank.');
  }
}
