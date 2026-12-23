export class ListAdminProductsQuery {
  constructor(
    public readonly filters: {
      status?: string;
      type?: string;
      category?: string;
      q?: string;
      published?: boolean;
      hasBlockers?: boolean;
    },
    public readonly limit: number,
    public readonly cursor?: string,
  ) {}
}

export class GetAdminProductQuery {
  constructor(public readonly productId: string) {}
}

export class ListProductCategoriesQuery {
  constructor(public readonly hideEmpty = false) {}
}

export class ListAdminProductCategoriesQuery {
  constructor() {}
}

export class ListAdminCatalogFacetsQuery {
  constructor(public readonly facetType?: string) {}
}

export class ListPublicCatalogFacetsQuery {}

export class ListVariantStockMovementsQuery {
  constructor(
    public readonly variantId: string,
    public readonly limit: number,
    public readonly cursor?: string,
  ) {}
}

export class CatalogSellabilityReportQuery {
  constructor(
    public readonly limit: number,
    public readonly cursor?: string,
  ) {}
}

export class GetMediaUrlQuery {
  constructor(public readonly mediaId: string) {}
}

export class ListAdminDownloadFilesQuery {
  constructor(public readonly productId: string) {}
}
