import {
  AdminArchiveProductDto,
  AdminCreateCategoryDto,
  AdminCreateFacetDto,
  AdminCreateSlotDto,
  AdminCreateSlotOptionDto,
  AdminCreateVariantDto,
  AdminDeactivateVariantDto,
  AdminDeleteCategoryDto,
  AdminProductMediaDto,
  AdminProductOptionsDto,
  AdminPublishProductDto,
  AdminRestoreProductDto,
  AdminSetGroupedMembersDto,
  AdminSetProductFacetsDto,
  AdminStockAdjustmentDto,
  AdminUpdateCategoryDto,
  AdminUpdateDownloadFileDto,
  AdminUpdateFacetDto,
  AdminUpdateProductMediaDto,
  AdminUpdateSlotDto,
  AdminUpdateSlotOptionDto,
  AdminUpdateVariantDto,
  AdminMediaPresignDto,
  AdminRequestProductMediaDto,
} from '../dto/commerce.requests.dto';

export class CreateProductCategoryCommand {
  constructor(
    public readonly input: AdminCreateCategoryDto,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateProductCategoryCommand {
  constructor(
    public readonly categoryId: string,
    public readonly input: AdminUpdateCategoryDto,
    public readonly actorUserId: string,
  ) {}
}

export class DeleteProductCategoryCommand {
  constructor(
    public readonly categoryId: string,
    public readonly input: AdminDeleteCategoryDto,
    public readonly actorUserId: string,
  ) {}
}

export class CreateProductVariantCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminCreateVariantDto,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateVariantCommand {
  constructor(
    public readonly variantId: string,
    public readonly input: AdminUpdateVariantDto,
    public readonly actorUserId: string,
  ) {}
}

export class DeactivateVariantCommand {
  constructor(
    public readonly variantId: string,
    public readonly input: AdminDeactivateVariantDto,
    public readonly actorUserId: string,
  ) {}
}

export class AdjustVariantStockCommand {
  constructor(
    public readonly variantId: string,
    public readonly input: AdminStockAdjustmentDto,
    public readonly actorUserId: string,
  ) {}
}

export class ReplaceProductOptionsCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminProductOptionsDto,
    public readonly actorUserId: string,
  ) {}
}

export class PresignMediaUploadCommand {
  constructor(public readonly input: AdminMediaPresignDto) {}
}

export class RegisterProductMediaCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminProductMediaDto,
    public readonly actorUserId: string,
  ) {}
}

export class RequestProductMediaUploadCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminRequestProductMediaDto,
    public readonly actorUserId: string,
  ) {}
}

export class ConfirmProductMediaCommand {
  constructor(
    public readonly productId: string,
    public readonly mediaId: string,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateProductMediaCommand {
  constructor(
    public readonly productId: string,
    public readonly mediaId: string,
    public readonly input: AdminUpdateProductMediaDto,
    public readonly actorUserId: string,
  ) {}
}

export class RemoveProductMediaCommand {
  constructor(
    public readonly productId: string,
    public readonly mediaId: string,
    public readonly actorUserId: string,
  ) {}
}

export class CreateCatalogFacetCommand {
  constructor(
    public readonly input: AdminCreateFacetDto,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateCatalogFacetCommand {
  constructor(
    public readonly facetId: string,
    public readonly input: AdminUpdateFacetDto,
    public readonly actorUserId: string,
  ) {}
}

export class DeleteCatalogFacetCommand {
  constructor(
    public readonly facetId: string,
    public readonly actorUserId: string,
  ) {}
}

export class SetProductFacetsCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminSetProductFacetsDto,
    public readonly actorUserId: string,
  ) {}
}

export class CreateCompositeSlotCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminCreateSlotDto,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateCompositeSlotCommand {
  constructor(
    public readonly slotId: string,
    public readonly input: AdminUpdateSlotDto,
    public readonly actorUserId: string,
  ) {}
}

export class DeleteCompositeSlotCommand {
  constructor(
    public readonly slotId: string,
    public readonly actorUserId: string,
  ) {}
}

export class CreateCompositeSlotOptionCommand {
  constructor(
    public readonly slotId: string,
    public readonly input: AdminCreateSlotOptionDto,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateCompositeSlotOptionCommand {
  constructor(
    public readonly optionId: string,
    public readonly input: AdminUpdateSlotOptionDto,
    public readonly actorUserId: string,
  ) {}
}

export class DeleteCompositeSlotOptionCommand {
  constructor(
    public readonly optionId: string,
    public readonly actorUserId: string,
  ) {}
}

export class SetGroupedMembersCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminSetGroupedMembersDto,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateDownloadFileCommand {
  constructor(
    public readonly fileId: string,
    public readonly input: AdminUpdateDownloadFileDto,
    public readonly actorUserId: string,
  ) {}
}

export class DeleteDownloadFileCommand {
  constructor(
    public readonly fileId: string,
    public readonly actorUserId: string,
  ) {}
}

export class SubmitProductReviewCommand {
  constructor(
    public readonly productId: string,
    public readonly actorUserId: string,
  ) {}
}

export class PublishProductCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminPublishProductDto,
    public readonly actorUserId: string,
  ) {}
}

export class UnpublishProductCommand {
  constructor(
    public readonly productId: string,
    public readonly actorUserId: string,
  ) {}
}

export class ArchiveProductCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminArchiveProductDto,
    public readonly actorUserId: string,
  ) {}
}

export class RestoreProductCommand {
  constructor(
    public readonly productId: string,
    public readonly input: AdminRestoreProductDto,
    public readonly actorUserId: string,
  ) {}
}
