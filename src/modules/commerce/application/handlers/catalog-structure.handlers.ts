import {
  CommandHandler,
  ICommandHandler,
  QueryHandler,
  IQueryHandler,
} from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ProductRepository } from '../../infrastructure/repositories/product.repository';
import {
  CreateCompositeSlotCommand,
  CreateCompositeSlotOptionCommand,
  DeleteCompositeSlotCommand,
  DeleteCompositeSlotOptionCommand,
  DeleteDownloadFileCommand,
  SetGroupedMembersCommand,
  UpdateCompositeSlotCommand,
  UpdateCompositeSlotOptionCommand,
  UpdateDownloadFileCommand,
} from '../commands/catalog.commands';
import { ListAdminDownloadFilesQuery } from '../queries/catalog.queries';
import {
  AdminDownloadFileDto,
  ProductDetailDto,
} from '../dto/commerce.responses.dto';
import { toProductDetail } from '../dto/commerce.mapper';
import { badRequest, notFound, stateConflict, unprocessable } from '../errors';

@CommandHandler(CreateCompositeSlotCommand)
export class CreateCompositeSlotHandler implements ICommandHandler<CreateCompositeSlotCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(
    command: CreateCompositeSlotCommand,
  ): Promise<ProductDetailDto> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    if (!productId) throw notFound('Product not found.');
    const product = await this.products.findAdminDetail(productId);
    if (!product) throw notFound('Product not found.');
    if (product.productType !== 'composite') {
      throw unprocessable(
        'SLOT_NOT_ALLOWED',
        'Only composite products can define slots.',
      );
    }
    if (command.input.minSelect > command.input.maxSelect) {
      throw badRequest('Slot minimum cannot exceed its maximum.');
    }
    await this.products.createSlot(productId, {
      name: command.input.name,
      description: command.input.description ?? null,
      position: command.input.position ?? 0,
      minSelect: command.input.minSelect,
      maxSelect: command.input.maxSelect,
    });
    return this.refresh(productId);
  }

  private async refresh(productId: string): Promise<ProductDetailDto> {
    const refreshed = await this.products.findAdminDetail(productId);
    return toProductDetail(refreshed as never);
  }
}

@CommandHandler(UpdateCompositeSlotCommand)
export class UpdateCompositeSlotHandler implements ICommandHandler<UpdateCompositeSlotCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(
    command: UpdateCompositeSlotCommand,
  ): Promise<ProductDetailDto> {
    const slotId = PrefixedId.tryAnyToUuid(command.slotId);
    if (!slotId) throw notFound('Slot not found.');
    const slot = await this.products.findSlotById(slotId);
    if (!slot) throw notFound('Slot not found.');
    const min = command.input.minSelect ?? slot.minSelect;
    const max = command.input.maxSelect ?? slot.maxSelect;
    if (min > max) throw badRequest('Slot minimum cannot exceed its maximum.');
    await this.products.updateSlot(slotId, {
      ...(command.input.name !== undefined ? { name: command.input.name } : {}),
      ...(command.input.description !== undefined
        ? { description: command.input.description }
        : {}),
      ...(command.input.position !== undefined
        ? { position: command.input.position }
        : {}),
      ...(command.input.minSelect !== undefined
        ? { minSelect: command.input.minSelect }
        : {}),
      ...(command.input.maxSelect !== undefined
        ? { maxSelect: command.input.maxSelect }
        : {}),
    });
    const refreshed = await this.products.findAdminDetail(
      slot.compositeProductId,
    );
    return toProductDetail(refreshed as never);
  }
}

@CommandHandler(DeleteCompositeSlotCommand)
export class DeleteCompositeSlotHandler implements ICommandHandler<DeleteCompositeSlotCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(command: DeleteCompositeSlotCommand): Promise<void> {
    const slotId = PrefixedId.tryAnyToUuid(command.slotId);
    if (!slotId) throw notFound('Slot not found.');
    const slot = await this.products.findSlotById(slotId);
    if (!slot) throw notFound('Slot not found.');
    const detail = await this.products.findAdminDetail(slot.compositeProductId);
    const row = detail?.compositeSlots.find((item) => item.id === slotId);
    if (row && row.options.length > 0) {
      throw stateConflict(
        'SLOT_NOT_EMPTY',
        'Remove the slot options before deleting the slot.',
      );
    }
    await this.products.deleteSlot(slotId);
  }
}

@CommandHandler(CreateCompositeSlotOptionCommand)
export class CreateCompositeSlotOptionHandler implements ICommandHandler<CreateCompositeSlotOptionCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(
    command: CreateCompositeSlotOptionCommand,
  ): Promise<ProductDetailDto> {
    const slotId = PrefixedId.tryAnyToUuid(command.slotId);
    if (!slotId) throw notFound('Slot not found.');
    const slot = await this.products.findSlotById(slotId);
    if (!slot) throw notFound('Slot not found.');
    const productId = PrefixedId.tryAnyToUuid(command.input.productId);
    if (!productId) throw badRequest('Unknown option product.');
    const product = await this.products.findAdminDetail(productId);
    if (!product) throw badRequest('Unknown option product.');
    if (
      product.productType !== 'simple' &&
      product.productType !== 'variable'
    ) {
      throw badRequest('Options must reference a simple or variable product.');
    }
    if (!product.published) {
      throw unprocessable(
        'COMPOSITE_OPTION_UNPUBLISHED',
        'Composite options must reference published products.',
      );
    }
    let componentVariantId: string | null = null;
    if (command.input.variantId) {
      const variantId = PrefixedId.tryAnyToUuid(command.input.variantId);
      const variant = variantId
        ? await this.products.findVariantById(variantId)
        : null;
      if (!variant || variant.productId !== productId) {
        throw badRequest('Pinned variant must belong to the option product.');
      }
      if (!variant.active) {
        throw unprocessable(
          'COMPOSITE_OPTION_INACTIVE',
          'Pinned variants must be active.',
        );
      }
      componentVariantId = variant.id;
    }
    await this.products.createSlotOption(slotId, {
      productId,
      componentVariantId,
      quantity: command.input.quantity ?? 1,
      priceOverride: command.input.priceOverride ?? null,
      sortOrder: command.input.sortOrder ?? 0,
    });
    const refreshed = await this.products.findAdminDetail(
      slot.compositeProductId,
    );
    return toProductDetail(refreshed as never);
  }
}

@CommandHandler(UpdateCompositeSlotOptionCommand)
export class UpdateCompositeSlotOptionHandler implements ICommandHandler<UpdateCompositeSlotOptionCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(
    command: UpdateCompositeSlotOptionCommand,
  ): Promise<ProductDetailDto> {
    const optionId = PrefixedId.tryAnyToUuid(command.optionId);
    if (!optionId) throw notFound('Slot option not found.');
    const option = await this.products.findSlotOptionById(optionId);
    if (!option) throw notFound('Slot option not found.');
    if (command.input.variantId !== undefined) {
      if (command.input.variantId === null) {
        await this.products.updateSlotOption(optionId, {
          componentVariantId: null,
        });
      } else {
        const variantId = PrefixedId.tryAnyToUuid(command.input.variantId);
        const variant = variantId
          ? await this.products.findVariantById(variantId)
          : null;
        if (!variant) throw badRequest('Unknown pinned variant.');
        await this.products.updateSlotOption(optionId, {
          componentVariantId: variant.id,
        });
      }
    }
    await this.products.updateSlotOption(optionId, {
      ...(command.input.quantity !== undefined
        ? { quantity: command.input.quantity }
        : {}),
      ...(command.input.priceOverride !== undefined
        ? { priceOverride: command.input.priceOverride }
        : {}),
      ...(command.input.sortOrder !== undefined
        ? { sortOrder: command.input.sortOrder }
        : {}),
    });
    const refreshed = await this.products.findAdminDetail(
      option.slot.compositeProductId,
    );
    return toProductDetail(refreshed as never);
  }
}

@CommandHandler(DeleteCompositeSlotOptionCommand)
export class DeleteCompositeSlotOptionHandler implements ICommandHandler<DeleteCompositeSlotOptionCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(command: DeleteCompositeSlotOptionCommand): Promise<void> {
    const optionId = PrefixedId.tryAnyToUuid(command.optionId);
    if (!optionId) throw notFound('Slot option not found.');
    if (!(await this.products.findSlotOptionById(optionId))) {
      throw notFound('Slot option not found.');
    }
    await this.products.deleteSlotOption(optionId);
  }
}

@CommandHandler(SetGroupedMembersCommand)
export class SetGroupedMembersHandler implements ICommandHandler<SetGroupedMembersCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(command: SetGroupedMembersCommand): Promise<ProductDetailDto> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    if (!productId) throw notFound('Product not found.');
    const product = await this.products.findAdminDetail(productId);
    if (!product) throw notFound('Product not found.');
    if (product.productType !== 'grouped') {
      throw unprocessable(
        'MEMBERS_NOT_ALLOWED',
        'Only grouped products can have members.',
      );
    }
    const seen = new Set<string>();
    const members: Array<{
      productId: string;
      defaultQuantity: number;
      sortOrder: number;
    }> = [];
    for (const [index, member] of command.input.members.entries()) {
      const memberId = PrefixedId.tryAnyToUuid(member.productId);
      if (!memberId || memberId === productId) {
        throw badRequest('Invalid grouped member.');
      }
      if (seen.has(memberId)) throw badRequest('Duplicate grouped member.');
      seen.add(memberId);
      const memberProduct = await this.products.findAdminDetail(memberId);
      if (!memberProduct) throw badRequest('Unknown grouped member.');
      if (!memberProduct.published) {
        throw unprocessable(
          'MEMBER_NOT_PUBLISHED',
          'Grouped members must be published.',
        );
      }
      if ((member.defaultQuantity ?? 1) < 1) {
        throw badRequest('Member quantity must be at least 1.');
      }
      members.push({
        productId: memberId,
        defaultQuantity: member.defaultQuantity ?? 1,
        sortOrder: member.sortOrder ?? index,
      });
    }
    await this.products.setGroupedMembers(productId, members);
    const refreshed = await this.products.findAdminDetail(productId);
    return toProductDetail(refreshed as never);
  }
}

@QueryHandler(ListAdminDownloadFilesQuery)
export class ListAdminDownloadFilesHandler implements IQueryHandler<ListAdminDownloadFilesQuery> {
  constructor(private readonly products: ProductRepository) {}

  async execute(
    query: ListAdminDownloadFilesQuery,
  ): Promise<AdminDownloadFileDto[]> {
    const productId = PrefixedId.tryAnyToUuid(query.productId);
    if (!productId) throw notFound('Product not found.');
    if (!(await this.products.findDetail(productId))) {
      throw notFound('Product not found.');
    }
    const files = await this.products.listDownloadFiles(productId);
    return files.map((file) => ({
      id: PrefixedId.format('downloadFile', file.id),
      productId: PrefixedId.format('product', productId),
      fileName: file.fileName,
      objectKey: file.objectKey,
      fileSizeBytes: file.fileSizeBytes,
      mimeType: file.mimeType,
      sortOrder: file.sortOrder,
      createdAt: file.createdAt.toISOString(),
    }));
  }
}

@CommandHandler(UpdateDownloadFileCommand)
export class UpdateDownloadFileHandler implements ICommandHandler<UpdateDownloadFileCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(command: UpdateDownloadFileCommand): Promise<void> {
    const fileId = PrefixedId.tryAnyToUuid(command.fileId);
    if (!fileId) throw notFound('Download file not found.');
    const file = await this.products.findDownloadFile(fileId);
    if (!file || file.deletedAt) throw notFound('Download file not found.');
    await this.products.updateDownloadFile(fileId, {
      ...(command.input.fileName !== undefined
        ? { fileName: command.input.fileName }
        : {}),
      ...(command.input.sortOrder !== undefined
        ? { sortOrder: command.input.sortOrder }
        : {}),
    });
  }
}

@CommandHandler(DeleteDownloadFileCommand)
export class DeleteDownloadFileHandler implements ICommandHandler<DeleteDownloadFileCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(command: DeleteDownloadFileCommand): Promise<void> {
    const fileId = PrefixedId.tryAnyToUuid(command.fileId);
    if (!fileId) throw notFound('Download file not found.');
    const file = await this.products.findDownloadFile(fileId);
    if (!file || file.deletedAt) throw notFound('Download file not found.');
    await this.products.softDeleteDownloadFile(fileId);
  }
}
