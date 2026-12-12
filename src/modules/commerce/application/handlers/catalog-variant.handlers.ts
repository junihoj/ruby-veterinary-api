import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ProductRepository } from '../../infrastructure/repositories/product.repository';
import { StockRepository } from '../../infrastructure/repositories/stock.repository';
import {
  AdjustVariantStockCommand,
  CreateProductVariantCommand,
  DeactivateVariantCommand,
  ReplaceProductOptionsCommand,
  UpdateVariantCommand,
} from '../commands/catalog.commands';
import {
  ProductDetailDto,
  ProductVariantDto,
  StockMovementDto,
} from '../dto/commerce.responses.dto';
import { toProductDetail, toVariantDto } from '../dto/commerce.mapper';
import { badRequest, notFound, stateConflict, unprocessable } from '../errors';

function signatureOf(ids: string[]): string | null {
  if (ids.length === 0) return null;
  return [...ids].sort().join('|');
}

@CommandHandler(CreateProductVariantCommand)
export class CreateProductVariantHandler implements ICommandHandler<CreateProductVariantCommand> {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly products: ProductRepository,
  ) {}

  async execute(
    command: CreateProductVariantCommand,
  ): Promise<ProductVariantDto> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    if (!productId) throw notFound('Product not found.');
    const product = await this.products.findAdminDetail(productId);
    if (!product) throw notFound('Product not found.');
    if (
      product.productType === 'grouped' ||
      product.productType === 'external'
    ) {
      throw unprocessable(
        'VARIANT_NOT_ALLOWED',
        'Grouped and external products do not have variants.',
      );
    }

    if (await this.products.findBySku(command.input.sku)) {
      throw stateConflict('SKU_ALREADY_EXISTS', 'That SKU is already in use.');
    }
    const priceMinor = priceToMinor(command.input.price);
    if (priceMinor <= 0) {
      throw badRequest('Variant price must be greater than zero.');
    }

    const optionValueIds = (command.input.optionValueIds ?? []).map((raw) => {
      const id = PrefixedId.tryAnyToUuid(raw);
      if (!id) throw badRequest('Unknown option value.');
      return id;
    });
    const signature = await this.validateOptions(
      product,
      optionValueIds,
      product.id,
    );
    if (
      signature &&
      product.variants.some(
        (variant) => variant.active && variant.optionSignature === signature,
      )
    ) {
      throw unprocessable(
        'VARIANT_COMBINATION_EXISTS',
        'Another variant already uses that option combination.',
      );
    }

    const variant = await this.products.createVariant(productId, {
      name: command.input.name,
      sku: command.input.sku,
      price: command.input.price,
      compareAtPrice: command.input.compareAtPrice ?? null,
      currency: command.input.currency ?? this.config.money.currency,
      stockQuantity: command.input.stockQuantity ?? 0,
      lowStockThreshold: command.input.lowStockThreshold ?? null,
      weightGrams: command.input.weightGrams ?? null,
      isDefault: command.input.isDefault ?? product.variants.length === 0,
      active: command.input.active ?? true,
      optionSignature: signature,
      optionValueIds,
    });
    return toVariantDto(variant);
  }

  private async validateOptions(
    product: Awaited<ReturnType<ProductRepository['findAdminDetail']>>,
    optionValueIds: string[],
    productId: string,
  ): Promise<string | null> {
    const optionValues =
      await this.products.findOptionValuesByIds(optionValueIds);
    if (optionValues.length !== optionValueIds.length) {
      throw badRequest('Unknown option value.');
    }
    if (optionValues.some((value) => value.option.productId !== productId)) {
      throw badRequest('Option values must belong to this product.');
    }
    const optionIds = new Set(
      (product?.options ?? []).map((option) => option.id),
    );
    const suppliedOptionIds = new Set(
      optionValues.map((value) => value.option.id),
    );
    if (optionIds.size > 0) {
      if (suppliedOptionIds.size !== optionIds.size) {
        throw badRequest('Each variant needs one value for every option.');
      }
      for (const optionId of suppliedOptionIds) {
        if (!optionIds.has(optionId)) {
          throw badRequest('Option values must belong to this product.');
        }
      }
    } else if (optionValueIds.length > 0) {
      throw badRequest('This product has no options to map.');
    }
    return signatureOf(optionValueIds);
  }
}

@CommandHandler(UpdateVariantCommand)
export class UpdateVariantHandler implements ICommandHandler<UpdateVariantCommand> {
  constructor(
    private readonly products: ProductRepository,
    private readonly stock: StockRepository,
  ) {}

  async execute(command: UpdateVariantCommand): Promise<ProductVariantDto> {
    const variantId = PrefixedId.tryAnyToUuid(command.variantId);
    if (!variantId) throw notFound('Variant not found.');
    const variant = await this.products.findVariantById(variantId);
    if (!variant) throw notFound('Variant not found.');
    const product = await this.products.findAdminDetail(variant.productId);
    if (!product) throw notFound('Product not found.');

    if (
      command.input.sku &&
      (await this.products.findBySku(command.input.sku, variantId))
    ) {
      throw stateConflict('SKU_ALREADY_EXISTS', 'That SKU is already in use.');
    }
    if (
      command.input.price !== undefined &&
      priceToMinor(command.input.price) <= 0
    ) {
      throw badRequest('Variant price must be greater than zero.');
    }

    if (
      command.input.active === false &&
      variant.active &&
      product.published &&
      (await this.products.countActiveVariants(product.id)) <= 1
    ) {
      throw stateConflict(
        'LAST_ACTIVE_VARIANT',
        'A published product needs at least one active variant.',
      );
    }

    let signature: string | null | undefined;
    let parsedOptionValueIds: string[] | undefined;
    if (command.input.optionValueIds !== undefined) {
      parsedOptionValueIds = command.input.optionValueIds.map((raw) => {
        const id = PrefixedId.tryAnyToUuid(raw);
        if (!id) throw badRequest('Unknown option value.');
        return id;
      });
      const optionValues =
        await this.products.findOptionValuesByIds(parsedOptionValueIds);
      if (optionValues.length !== parsedOptionValueIds.length) {
        throw badRequest('Unknown option value.');
      }
      if (optionValues.some((value) => value.option.productId !== product.id)) {
        throw badRequest('Option values must belong to this product.');
      }
      const optionIds = new Set((product.options ?? []).map((o) => o.id));
      const supplied = new Set(optionValues.map((v) => v.option.id));
      if (optionIds.size > 0 && supplied.size !== optionIds.size) {
        throw badRequest('Each variant needs one value for every option.');
      }
      signature = signatureOf(parsedOptionValueIds);
      if (
        signature &&
        product.variants.some(
          (other) =>
            other.id !== variantId &&
            other.active &&
            other.optionSignature === signature,
        )
      ) {
        throw unprocessable(
          'VARIANT_COMBINATION_EXISTS',
          'Another variant already uses that option combination.',
        );
      }
    }

    if (command.input.isDefault) {
      await this.products.clearDefaultVariant(product.id, variantId);
    }
    if (command.input.stockQuantity !== undefined) {
      const result = await this.stock.adjust({
        variantId,
        mode: 'absolute',
        quantity: command.input.stockQuantity,
        reasonCode: 'adjustment',
        actorUserId: command.actorUserId,
        allowBelowReserved: false,
      });
      if (result?.invalid === 'negative') {
        throw unprocessable(
          'STOCK_ADJUSTMENT_INVALID',
          'Stock cannot be negative.',
        );
      }
      if (result?.invalid === 'below_reserved') {
        throw unprocessable(
          'STOCK_BELOW_RESERVED',
          'Stock cannot be set below the reserved quantity.',
        );
      }
    }

    const updated = await this.products.updateVariant(variantId, {
      ...(command.input.name !== undefined ? { name: command.input.name } : {}),
      ...(command.input.sku !== undefined ? { sku: command.input.sku } : {}),
      ...(command.input.price !== undefined
        ? { price: command.input.price }
        : {}),
      ...(command.input.compareAtPrice !== undefined
        ? { compareAtPrice: command.input.compareAtPrice }
        : {}),
      ...(command.input.lowStockThreshold !== undefined
        ? { lowStockThreshold: command.input.lowStockThreshold }
        : {}),
      ...(command.input.weightGrams !== undefined
        ? { weightGrams: command.input.weightGrams }
        : {}),
      ...(command.input.isDefault !== undefined
        ? { isDefault: command.input.isDefault }
        : {}),
      ...(command.input.active !== undefined
        ? { active: command.input.active }
        : {}),
    });
    if (signature !== undefined) {
      await this.products.setVariantOptionValues(
        variantId,
        parsedOptionValueIds ?? [],
        signature,
      );
    }
    const refreshed = await this.products.findVariantById(variantId);
    return toVariantDto(refreshed ?? updated);
  }
}

@CommandHandler(DeactivateVariantCommand)
export class DeactivateVariantHandler implements ICommandHandler<DeactivateVariantCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(command: DeactivateVariantCommand): Promise<ProductVariantDto> {
    const variantId = PrefixedId.tryAnyToUuid(command.variantId);
    if (!variantId) throw notFound('Variant not found.');
    const variant = await this.products.findVariantById(variantId);
    if (!variant) throw notFound('Variant not found.');
    const product = await this.products.findAdminDetail(variant.productId);
    if (!product) throw notFound('Product not found.');
    if (
      variant.active &&
      product.published &&
      (await this.products.countActiveVariants(product.id)) <= 1
    ) {
      throw stateConflict(
        'LAST_ACTIVE_VARIANT',
        'A published product needs at least one active variant.',
      );
    }
    await this.products.deactivateVariant(variantId);
    return toVariantDto({ ...variant, active: false });
  }
}

@CommandHandler(AdjustVariantStockCommand)
export class AdjustVariantStockHandler implements ICommandHandler<AdjustVariantStockCommand> {
  constructor(
    private readonly products: ProductRepository,
    private readonly stock: StockRepository,
  ) {}

  async execute(
    command: AdjustVariantStockCommand,
  ): Promise<{ variant: ProductVariantDto; movement: StockMovementDto }> {
    const variantId = PrefixedId.tryAnyToUuid(command.variantId);
    if (!variantId) throw notFound('Variant not found.');
    const variant = await this.products.findVariantById(variantId);
    if (!variant) throw notFound('Variant not found.');

    const result = await this.stock.adjust({
      variantId,
      mode: command.input.mode,
      quantity: command.input.quantity,
      reasonCode: command.input.reasonCode,
      note: command.input.note ?? null,
      actorUserId: command.actorUserId,
      allowBelowReserved: command.input.allowBelowReserved ?? false,
    });
    if (!result) throw notFound('Variant not found.');
    if (result.invalid === 'negative') {
      throw unprocessable(
        'STOCK_ADJUSTMENT_INVALID',
        'Stock cannot be negative.',
      );
    }
    if (result.invalid === 'below_reserved') {
      throw unprocessable(
        'STOCK_BELOW_RESERVED',
        'Stock cannot be set below the reserved quantity.',
      );
    }
    const movements = await this.stock.listByVariant(variantId, 1);
    const movement = movements[0];
    return {
      variant: toVariantDto(result.variant),
      movement: {
        id: PrefixedId.format('stockMovement', movement.id),
        variantId: PrefixedId.format('variant', movement.variantId),
        delta: movement.delta,
        resultingQuantity: movement.resultingQuantity,
        reasonCode: movement.reasonCode,
        note: movement.note,
        actorUserId: movement.actorUserId
          ? PrefixedId.format('user', movement.actorUserId)
          : null,
        createdAt: movement.createdAt.toISOString(),
      },
    };
  }
}

@CommandHandler(ReplaceProductOptionsCommand)
export class ReplaceProductOptionsHandler implements ICommandHandler<ReplaceProductOptionsCommand> {
  constructor(private readonly products: ProductRepository) {}

  async execute(
    command: ReplaceProductOptionsCommand,
  ): Promise<ProductDetailDto> {
    const productId = PrefixedId.tryAnyToUuid(command.productId);
    if (!productId) throw notFound('Product not found.');
    const product = await this.products.findAdminDetail(productId);
    if (!product) throw notFound('Product not found.');
    if (product.productType !== 'variable') {
      throw unprocessable(
        'OPTIONS_NOT_ALLOWED',
        'Only variable products can define options.',
      );
    }
    if ((await this.products.countVariantOptionLinks(productId)) > 0) {
      throw unprocessable(
        'VARIANT_OPTIONS_IN_USE',
        'Remove or update existing variant option values first.',
      );
    }
    const names = new Set<string>();
    for (const option of command.input.options) {
      if (names.has(option.name)) {
        throw badRequest('Option names must be unique.');
      }
      names.add(option.name);
      const values = new Set<string>();
      for (const value of option.values) {
        if (values.has(value.value)) {
          throw badRequest('Option values must be unique per option.');
        }
        values.add(value.value);
      }
    }
    await this.products.replaceOptions(
      productId,
      command.input.options.map((option, index) => ({
        name: option.name,
        position: option.position ?? index,
        values: option.values.map((value, valueIndex) => ({
          value: value.value,
          position: value.position ?? valueIndex,
        })),
      })),
    );
    const refreshed = await this.products.findAdminDetail(productId);
    return toProductDetail(refreshed as never);
  }
}

export function priceToMinor(value: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return 0;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}
