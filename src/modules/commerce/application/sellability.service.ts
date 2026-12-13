import { Injectable } from '@nestjs/common';
import { toMinor } from './money';
import type { SellabilityBlockerDto } from './dto/commerce.responses.dto';

type DecimalLike = { toString(): string };

export interface SellabilityRow {
  productType: string;
  isVirtual: boolean;
  isDownloadable: boolean;
  pricingMode: string | null;
  externalUrl: string | null;
  buttonText: string | null;
  categoryId: string;
  variants: Array<{
    id: string;
    active: boolean;
    isDefault: boolean;
    price: DecimalLike;
    stockQuantity: number;
    optionValues?: Array<{
      optionValue: { id: string; option: { id: string } };
    }>;
  }>;
  options?: Array<{ id: string; name: string }>;
  media?: Array<{
    altText: string | null;
    decorative?: boolean;
    status?: string;
  }>;
  groupedParent?: Array<{
    defaultQuantity: number;
    memberProduct: { published: boolean };
  }>;
  compositeSlots?: Array<{
    minSelect: number;
    maxSelect: number;
    options: Array<{
      priceOverride: DecimalLike | null;
      quantity: number;
      product: { published: boolean };
      pinnedVariant: { active: boolean; price: DecimalLike } | null;
    }>;
  }>;
  downloadFiles?: Array<{ id: string }>;
}

/**
 * M12 sellability checklist. Pure evaluation over the product aggregate; the
 * publish handler turns blockers into `422 PRODUCT_NOT_SELLABLE`, and the
 * read-only debt report reuses the same result.
 */
@Injectable()
export class SellabilityService {
  evaluate(row: SellabilityRow): SellabilityBlockerDto[] {
    const blockers: SellabilityBlockerDto[] = [];
    const active = row.variants.filter((variant) => variant.active);

    if (!row.categoryId) {
      blockers.push({
        code: 'CATEGORY_REQUIRED',
        field: 'categoryId',
        message: 'Assign a category before publishing.',
      });
    }

    if (row.productType === 'external') {
      if (!row.externalUrl || !isHttpUrl(row.externalUrl)) {
        blockers.push({
          code: 'EXTERNAL_URL_REQUIRED',
          field: 'externalUrl',
          message: 'External products need an absolute http(s) URL.',
        });
      }
      if (!row.buttonText?.trim()) {
        blockers.push({
          code: 'EXTERNAL_BUTTON_REQUIRED',
          field: 'buttonText',
          message: 'External products need button text.',
        });
      }
      return blockers;
    }

    if (!row.media || row.media.length === 0) {
      blockers.push({
        code: 'MEDIA_REQUIRED',
        field: 'media',
        message: 'Add at least one product image.',
      });
    } else if (
      row.media.some(
        (media) =>
          (media.status !== undefined && media.status !== 'ready') ||
          (!media.decorative && !media.altText?.trim()),
      )
    ) {
      blockers.push({
        code: 'MEDIA_ALT_TEXT_REQUIRED',
        field: 'media',
        message:
          'Every product image must be ready and have alt text or be decorative.',
      });
    }

    if (row.productType === 'grouped') {
      const members = row.groupedParent ?? [];
      if (members.length === 0) {
        blockers.push({
          code: 'MEMBER_REQUIRED',
          field: 'members',
          message: 'Add at least one member product.',
        });
      }
      for (const member of members) {
        if (!member.memberProduct.published) {
          blockers.push({
            code: 'MEMBER_NOT_PUBLISHED',
            field: 'members',
            message: 'Every grouped member must be published.',
          });
        }
        if (member.defaultQuantity < 1) {
          blockers.push({
            code: 'MEMBER_QUANTITY_INVALID',
            field: 'members',
            message: 'Member default quantity must be at least 1.',
          });
        }
      }
      return blockers;
    }

    if (row.productType === 'composite') {
      if (!row.pricingMode) {
        blockers.push({
          code: 'COMPOSITE_PRICING_MODE_REQUIRED',
          field: 'pricingMode',
          message: 'Choose fixed or sum pricing.',
        });
      }
      const slots = row.compositeSlots ?? [];
      if (slots.length === 0) {
        blockers.push({
          code: 'COMPOSITE_SLOT_REQUIRED',
          field: 'slots',
          message: 'Add at least one composite slot.',
        });
      }
      for (const slot of slots) {
        if (slot.minSelect < 0 || slot.minSelect > slot.maxSelect) {
          blockers.push({
            code: 'COMPOSITE_SLOT_INVALID',
            field: 'slots',
            message: 'Slot minimum must be between 0 and its maximum.',
          });
        }
        if (slot.options.length === 0) {
          blockers.push({
            code: 'COMPOSITE_SLOT_EMPTY',
            field: 'slots',
            message: 'Every slot needs at least one option.',
          });
        }
        for (const option of slot.options) {
          if (!option.product.published) {
            blockers.push({
              code: 'COMPOSITE_OPTION_UNPUBLISHED',
              field: 'slots',
              message: 'Composite options must reference published products.',
            });
          }
          if (option.pinnedVariant && !option.pinnedVariant.active) {
            blockers.push({
              code: 'COMPOSITE_OPTION_INACTIVE',
              field: 'slots',
              message: 'A pinned composite variant must be active.',
            });
          }
        }
      }
      if (row.pricingMode === 'fixed') {
        const defaultVariant = active.find((variant) => variant.isDefault);
        if (!defaultVariant) {
          blockers.push({
            code: 'DEFAULT_VARIANT_REQUIRED',
            field: 'variants',
            message: 'Fixed composites need a default variant.',
          });
        } else if (toMinor(defaultVariant.price.toString()) <= 0) {
          blockers.push({
            code: 'PRICE_REQUIRED',
            field: 'variants',
            message: 'The default variant price must be greater than zero.',
          });
        }
      }
      if (row.isDownloadable && (row.downloadFiles ?? []).length === 0) {
        blockers.push({
          code: 'DOWNLOAD_FILE_REQUIRED',
          field: 'downloadFiles',
          message: 'Add at least one downloadable file.',
        });
      }
      return blockers;
    }

    // simple / variable (including virtual/downloadable flags)
    if (active.length === 0) {
      blockers.push({
        code: 'VARIANT_REQUIRED',
        field: 'variants',
        message: 'Add at least one active variant.',
      });
    }
    if (active.length > 0 && !active.some((variant) => variant.isDefault)) {
      blockers.push({
        code: 'DEFAULT_VARIANT_REQUIRED',
        field: 'variants',
        message: 'Mark one variant as the default.',
      });
    }
    for (const variant of active) {
      if (toMinor(variant.price.toString()) <= 0) {
        blockers.push({
          code: 'PRICE_REQUIRED',
          field: 'variants',
          message: 'Every active variant needs a price greater than zero.',
        });
      }
      if (variant.stockQuantity < 0) {
        blockers.push({
          code: 'STOCK_INVALID',
          field: 'variants',
          message: 'Stock cannot be negative.',
        });
      }
    }

    if (row.options && row.options.length > 0) {
      const optionIds = new Set(row.options.map((option) => option.id));
      for (const variant of active) {
        const values = variant.optionValues ?? [];
        const mapped = new Set(
          values.map((link) => link.optionValue.option.id),
        );
        if (
          values.length !== optionIds.size ||
          mapped.size !== optionIds.size
        ) {
          blockers.push({
            code: 'OPTION_MAPPING_INCOMPLETE',
            field: 'variants',
            message:
              'Every active variant needs exactly one value for each option.',
          });
          break;
        }
        for (const optionId of mapped) {
          if (!optionIds.has(optionId)) {
            blockers.push({
              code: 'OPTION_MAPPING_INVALID',
              field: 'variants',
              message: 'A variant references an option from another product.',
            });
            break;
          }
        }
      }
    }

    if (row.isDownloadable && (row.downloadFiles ?? []).length === 0) {
      blockers.push({
        code: 'DOWNLOAD_FILE_REQUIRED',
        field: 'downloadFiles',
        message: 'Add at least one downloadable file.',
      });
    }

    return blockers;
  }
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
