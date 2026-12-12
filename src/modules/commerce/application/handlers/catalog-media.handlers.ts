import { randomUUID } from 'node:crypto';
import { Inject } from '@nestjs/common';
import {
  CommandHandler,
  ICommandHandler,
  QueryHandler,
  IQueryHandler,
} from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ProductMediaRepository } from '../../infrastructure/repositories/product-media.repository';
import { ProductRepository } from '../../infrastructure/repositories/product.repository';
import {
  PresignMediaUploadCommand,
  RegisterProductMediaCommand,
  RemoveProductMediaCommand,
  UpdateProductMediaCommand,
} from '../commands/catalog.commands';
import { GetMediaUrlQuery } from '../queries/catalog.queries';
import { MediaUrlDto, ProductMediaDto } from '../dto/commerce.responses.dto';
import { toProductMediaDto } from '../dto/commerce.mapper';
import { badRequest, notFound, stateConflict, unprocessable } from '../errors';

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
    if (!this.config.catalog.mediaMimeTypes.includes(mimeType)) {
      throw unprocessable(
        'MEDIA_TYPE_NOT_ALLOWED',
        'That file type is not allowed for product images.',
      );
    }
    if (byteSize > this.config.catalog.mediaMaxBytes) {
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
    if (!this.config.catalog.mediaMimeTypes.includes(input.mimeType)) {
      throw unprocessable(
        'MEDIA_TYPE_NOT_ALLOWED',
        'That file type is not allowed for product images.',
      );
    }
    if (input.byteSize > this.config.catalog.mediaMaxBytes) {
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
  constructor(private readonly media: ProductMediaRepository) {}

  async execute(command: RemoveProductMediaCommand): Promise<void> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    const mediaId = PrefixedId.tryAnyToUuid(command.mediaId);
    if (!productId || !mediaId) throw notFound('Image not found.');
    const existing = await this.media.findById(mediaId);
    if (!existing || existing.deletedAt || existing.productId !== productId) {
      throw notFound('Image not found.');
    }
    await this.media.softDelete(mediaId);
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

export function assertMediaAltText(value: string | undefined): void {
  if (value !== undefined && !value.trim()) {
    throw badRequest('Alt text cannot be blank.');
  }
}
