import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ClientRecordsFacadePort } from '../../../client-patient-records/application/facades/client-records-facade-port';
import { ListPrimaryVeterinariansQuery } from '../../../client-patient-records/application/queries/list-primary-veterinarians.query';
import { CartRepository } from '../../infrastructure/repositories/cart.repository';
import {
  cartLineRequiresPrescription,
  isDigitalLine,
} from '../cart-eligibility';
import { lineUnitPence } from '../line-pricing';
import {
  CheckoutBlockerDto,
  QuoteDto,
  QuoteLineDto,
} from '../dto/commerce.responses.dto';
import type { CartItemRow } from '../dto/commerce.mapper';
import { badRequest } from '../errors';
import { computeTotals, fromMinor, moneyPolicyFrom } from '../money';
import { CheckoutQuoteQuery } from '../queries/checkout-quote.query';

/**
 * Deterministic quote (M11): totals use the clinic's configured currency,
 * VAT rate, and shipping fee, and the response carries advisory
 * `checkoutBlockers` so the front end can fix pet/primary-vet/currency
 * problems before the final step. Checkout enforces the same rules.
 */
@QueryHandler(CheckoutQuoteQuery)
export class CheckoutQuoteHandler implements IQueryHandler<CheckoutQuoteQuery> {
  constructor(
    private readonly carts: CartRepository,
    private readonly clientRecords: ClientRecordsFacadePort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async execute(query: CheckoutQuoteQuery): Promise<QuoteDto> {
    const cart = await this.carts.findOpenByUserId(query.userId);
    if (!cart || cart.items.length === 0) {
      throw badRequest('Your cart is empty.');
    }

    if (query.fulfilmentMethod === 'digital') {
      const physical = cart.items.find((item) => !isDigitalLine(item));
      if (physical) {
        throw badRequest(
          'Digital fulfilment is available only when every item in the cart is virtual or downloadable.',
        );
      }
    }

    const policy = moneyPolicyFrom(this.config);
    const lines: QuoteLineDto[] = cart.items.map((item) => {
      const unitMinor = lineUnitPence(item);
      return {
        variantId: item.variantId
          ? PrefixedId.format('variant', item.variantId)
          : null,
        quantity: item.quantity,
        unitPrice: fromMinor(unitMinor),
        lineTotal: fromMinor(unitMinor * item.quantity),
      };
    });

    const totals = computeTotals(
      cart.items.map((item) => lineUnitPence(item) * item.quantity),
      query.fulfilmentMethod,
      policy,
    );

    return {
      fulfilmentMethod: query.fulfilmentMethod,
      currency: totals.currency,
      subtotal: totals.subtotal,
      taxTotal: totals.taxTotal,
      shippingTotal: totals.shippingTotal,
      grandTotal: totals.grandTotal,
      lines,
      checkoutBlockers: await this.checkoutBlockers(
        cart.items,
        policy.currency,
      ),
    };
  }

  private async checkoutBlockers(
    items: CartItemRow[],
    currency: string,
  ): Promise<CheckoutBlockerDto[]> {
    const blockers: CheckoutBlockerDto[] = [];
    const checkedPets = new Set<string>();

    for (const item of items) {
      const lineId = PrefixedId.format('cartItem', item.id);
      if (!item.product.published || (item.variant && !item.variant.active)) {
        blockers.push({
          code: 'ITEM_UNAVAILABLE',
          message: 'This product is no longer available.',
          lineId,
        });
        continue;
      }
      if (
        item.components.some(
          (component) =>
            !component.product.published || !component.variant.active,
        )
      ) {
        blockers.push({
          code: 'ITEM_UNAVAILABLE',
          message: 'An item in this box is no longer available.',
          lineId,
        });
        continue;
      }
      const currencies = [
        item.variant?.currency,
        ...item.components.map((component) => component.variant.currency),
      ].filter((value): value is string => Boolean(value));
      if (currencies.some((value) => value !== currency)) {
        blockers.push({
          code: 'CURRENCY_MISMATCH',
          message: `This item is priced in another currency; the clinic sells in ${currency}.`,
          lineId,
        });
      }

      if (!cartLineRequiresPrescription(item)) continue;
      if (!item.petId) {
        blockers.push({
          code: 'PET_REQUIRED_FOR_PRESCRIPTION',
          message: 'Choose the pet this prescription item is for.',
          lineId,
        });
        continue;
      }
      if (checkedPets.has(item.petId)) continue;
      checkedPets.add(item.petId);
      try {
        const links = await this.clientRecords.listPrimaryVeterinarians(
          new ListPrimaryVeterinariansQuery(
            PrefixedId.format('pet', item.petId),
          ),
        );
        if (!links.some((link) => link.effectiveTo === null)) {
          blockers.push({
            code: 'PRIMARY_VET_REQUIRED',
            message: 'This pet has no current primary veterinarian on file.',
            petId: PrefixedId.format('pet', item.petId),
            lineId,
          });
        }
      } catch {
        blockers.push({
          code: 'PRIMARY_VET_REQUIRED',
          message: 'This pet has no current primary veterinarian on file.',
          petId: PrefixedId.format('pet', item.petId),
          lineId,
        });
      }
    }
    return blockers;
  }
}
