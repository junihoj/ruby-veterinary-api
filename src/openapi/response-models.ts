import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * OpenAPI response models (M8).
 *
 * Runtime handlers return plain application DTOs; these classes exist purely
 * to give Swagger a stable, named schema for every operation. The operation
 * contract map in `operation-contracts.ts` binds each operationId to one of
 * these models, so a missing route cannot silently ship without a response
 * schema.
 */

export class PaginationMetaResponse {
  @ApiPropertyOptional()
  limit?: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  cursor?: string | null;

  @ApiPropertyOptional()
  hasMore?: boolean;

  @ApiPropertyOptional()
  total?: number;
}

export class ResponseMetaResponse {
  @ApiProperty()
  requestId: string;

  @ApiProperty()
  timestamp: string;

  @ApiPropertyOptional({ type: () => PaginationMetaResponse })
  pagination?: PaginationMetaResponse;

  @ApiPropertyOptional({
    description: 'True when the response was served from a short-TTL cache.',
  })
  cached?: boolean;
}

export class ErrorDetailResponse {
  @ApiPropertyOptional()
  code?: string;

  @ApiPropertyOptional()
  field?: string;

  @ApiProperty()
  issue: string;
}

export class ErrorBodyResponse {
  @ApiProperty()
  code: string;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional({ type: () => [ErrorDetailResponse] })
  details?: ErrorDetailResponse[];

  @ApiProperty()
  requestId: string;
}

export class ErrorEnvelopeResponse {
  @ApiProperty({ type: () => ErrorBodyResponse })
  error: ErrorBodyResponse;
}

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

export class AuthUserResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty({ enum: ['client', 'staff'] })
  kind: 'client' | 'staff';

  @ApiProperty({ type: [String] })
  roles: string[];

  @ApiProperty({
    description: 'True when identity.users.email_verified_at is set (M14).',
  })
  emailVerified: boolean;
}

export class AuthActionAcceptedResponse {
  @ApiProperty({ enum: ['accepted'] })
  status: 'accepted';
}

export class EmailVerifiedResponse {
  @ApiProperty({ enum: ['verified'] })
  status: 'verified';
}

export class DataExportQueuedResponse {
  @ApiProperty({ enum: ['queued'] })
  status: 'queued';
}

export class AccountDeletionRequestedResponse {
  @ApiProperty({ enum: ['requested'] })
  status: 'requested';
}

export class TokenPairResponse {
  @ApiProperty()
  accessToken: string;

  @ApiProperty()
  refreshToken: string;

  @ApiProperty({ enum: ['Bearer'] })
  tokenType: 'Bearer';

  @ApiProperty()
  expiresIn: number;
}

export class AuthTokensResponse {
  @ApiProperty({ type: () => TokenPairResponse })
  tokens: TokenPairResponse;

  @ApiProperty({ type: () => AuthUserResponse })
  user: AuthUserResponse;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export class HealthLiveResponse {
  @ApiProperty({ enum: ['ok'] })
  status: 'ok';
}

export class HealthIndicatorResponse {
  @ApiProperty({ enum: ['up', 'down'] })
  status: 'up' | 'down';

  @ApiPropertyOptional()
  message?: string;

  @ApiPropertyOptional()
  configured?: boolean;
}

export class HealthEmailCheckResponse {
  @ApiProperty({ enum: ['up'] })
  status: 'up';

  @ApiProperty({ enum: ['ok', 'degraded', 'disabled'] })
  smtpStatus: 'ok' | 'degraded' | 'disabled';

  @ApiProperty()
  configured: boolean;

  @ApiPropertyOptional()
  message?: string;
}

export class HealthReadyInfoResponse {
  @ApiPropertyOptional({ type: () => Object })
  database?: Record<string, unknown>;

  @ApiPropertyOptional({ type: () => Object })
  storage?: Record<string, unknown>;

  @ApiPropertyOptional({ type: () => Object })
  aiKb?: Record<string, unknown>;

  @ApiPropertyOptional({ type: () => HealthEmailCheckResponse })
  email?: HealthEmailCheckResponse;
}

export class HealthReadyResponse {
  @ApiProperty({ enum: ['ok', 'error', 'shutting_down'] })
  status: 'ok' | 'error' | 'shutting_down';

  @ApiPropertyOptional({ type: () => HealthReadyInfoResponse })
  info?: HealthReadyInfoResponse;

  @ApiPropertyOptional({ type: () => Object })
  error?: Record<string, unknown>;

  @ApiPropertyOptional({ type: () => Object })
  details?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// AI documents
// ---------------------------------------------------------------------------

export class AiFindingResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  rule: string;

  @ApiProperty({ type: String, nullable: true })
  excerpt: string | null;

  @ApiProperty()
  severity: string;
}

export class AiDocumentSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  category: string;

  @ApiProperty({ type: String, nullable: true })
  source: string | null;

  @ApiProperty()
  status: string;

  @ApiProperty({ type: String, nullable: true })
  effectiveDate: string | null;

  @ApiProperty()
  version: number;

  @ApiProperty()
  chunkCount: number;

  @ApiProperty({ type: () => [AiFindingResponse] })
  findings: AiFindingResponse[];

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class AiDocumentPageResponse {
  @ApiProperty({ type: () => [AiDocumentSummaryResponse] })
  items: AiDocumentSummaryResponse[];

  @ApiProperty({ type: String, nullable: true })
  cursor: string | null;

  @ApiProperty()
  hasMore: boolean;
}

// ---------------------------------------------------------------------------
// Care coordination / intake
// ---------------------------------------------------------------------------

export class AppointmentRequestResponse {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: String, nullable: true })
  userId: string | null;

  @ApiProperty()
  contactName: string;

  @ApiProperty()
  contactPhone: string;

  @ApiProperty()
  contactEmail: string;

  @ApiProperty()
  petName: string;

  @ApiPropertyOptional()
  petSpecies?: string;

  @ApiProperty()
  reason: string;

  @ApiPropertyOptional()
  preferredWindowStart?: string;

  @ApiPropertyOptional()
  preferredWindowEnd?: string;

  @ApiProperty()
  urgency: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class IntakeSubmissionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: String, nullable: true })
  userId: string | null;

  @ApiProperty()
  contactName: string;

  @ApiProperty()
  contactPhone: string;

  @ApiProperty()
  contactEmail: string;

  @ApiPropertyOptional()
  addressLine1?: string;

  @ApiPropertyOptional()
  addressLine2?: string;

  @ApiPropertyOptional()
  city?: string;

  @ApiPropertyOptional()
  postalCode?: string;

  @ApiPropertyOptional()
  country?: string;

  @ApiProperty()
  existingClient: boolean;

  @ApiPropertyOptional()
  preferredVetUserId?: string;

  @ApiPropertyOptional()
  notes?: string;

  @ApiProperty()
  status: string;

  @ApiProperty({ type: [String] })
  uploadIds: string[];

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class HistoryUploadResponse {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: String, nullable: true })
  appointmentRequestId: string | null;

  @ApiProperty({ type: String, nullable: true })
  intakeSubmissionId: string | null;

  @ApiPropertyOptional()
  fileName?: string;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  byteSize: number;

  @ApiProperty({ type: String, nullable: true })
  uploadedByUserId: string | null;

  @ApiProperty()
  status: string;

  @ApiProperty({ type: String, nullable: true })
  rejectionReason: string | null;

  @ApiProperty()
  createdAt: string;
}

export class CarePetSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  species: string;

  @ApiPropertyOptional()
  breed?: string;

  @ApiProperty()
  status: string;
}

export class CreateAppointmentRequestResultResponse {
  @ApiProperty()
  appointmentRequestId: string;

  @ApiProperty()
  status: string;
}

export class CreateIntakeSubmissionResultResponse {
  @ApiProperty()
  intakeSubmissionId: string;

  @ApiProperty()
  status: string;
}

export class IntakeStatusResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  status: string;
}

export class SignUploadResultResponse {
  @ApiProperty({ type: String, nullable: true })
  uploadId: string | null;

  @ApiProperty()
  objectKey: string;

  @ApiProperty()
  uploadUrl: string;

  @ApiProperty({ enum: ['PUT'] })
  method: 'PUT';

  @ApiProperty({ type: () => Object })
  headers: Record<string, string>;

  @ApiProperty()
  expiresAt: string;
}

export class UploadUrlResponse {
  @ApiProperty()
  url: string;

  @ApiProperty()
  expiresIn: number;

  @ApiPropertyOptional()
  fileName?: string;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  byteSize: number;
}

export class AcceptIntakeResultResponse {
  @ApiProperty({ enum: ['accepted'] })
  status: 'accepted';

  @ApiProperty()
  clientId: string;

  @ApiProperty({ type: () => [CarePetSummaryResponse] })
  pets: CarePetSummaryResponse[];
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export class ChatWebSessionResponse {
  @ApiProperty()
  sessionId: string;

  @ApiProperty()
  seq: number;

  @ApiProperty()
  expiresAt: string;
}

export class ChatMobileSessionResponse {
  @ApiProperty()
  sessionId: string;

  @ApiProperty()
  sessionToken: string;

  @ApiProperty()
  accessToken: string;

  @ApiProperty()
  refreshToken: string;

  @ApiProperty()
  expiresIn: number;
}

export class ChatRefreshResponse {
  @ApiProperty()
  accessToken: string;

  @ApiProperty()
  refreshToken: string;

  @ApiProperty()
  expiresIn: number;
}

export class ChatMessageResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  seq: number;

  @ApiProperty()
  direction: string;

  @ApiProperty()
  senderType: string;

  @ApiProperty()
  body: string;

  @ApiProperty()
  frameType: string;

  @ApiPropertyOptional({ type: [Object], nullable: true })
  citations: unknown[] | null;

  @ApiProperty()
  createdAt: string;
}

export class ChatMessagesResponse {
  @ApiProperty({ type: () => [ChatMessageResponse] })
  messages: ChatMessageResponse[];
}

export class TelegramAckResponse {
  @ApiProperty({ enum: [true] })
  ok: true;
}

// ---------------------------------------------------------------------------
// Client & patient records
// ---------------------------------------------------------------------------

export class ClientResponse {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: String, nullable: true })
  userId: string | null;

  @ApiProperty()
  displayName: string;

  @ApiPropertyOptional()
  email?: string;

  @ApiProperty()
  phone: string;

  @ApiPropertyOptional()
  addressLine1?: string;

  @ApiPropertyOptional()
  addressLine2?: string;

  @ApiPropertyOptional()
  city?: string;

  @ApiPropertyOptional()
  postalCode?: string;

  @ApiPropertyOptional()
  country?: string;

  @ApiProperty()
  preferredContact: string;

  @ApiProperty()
  source: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class ClientDetailResponse extends ClientResponse {
  @ApiProperty({ type: () => [PetResponse] })
  pets: PetResponse[];
}

export class PetResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  clientId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  species: string;

  @ApiPropertyOptional()
  breed?: string;

  @ApiPropertyOptional()
  sex?: string;

  @ApiPropertyOptional()
  neutered?: boolean;

  @ApiPropertyOptional()
  dateOfBirth?: string;

  @ApiPropertyOptional()
  weightKg?: number;

  @ApiPropertyOptional()
  microchipId?: string;

  @ApiPropertyOptional()
  notes?: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class OwnerPetSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  species: string;

  @ApiPropertyOptional()
  breed?: string;

  @ApiProperty()
  status: string;
}

export class MedicalHistoryRecordResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  petId: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  byteSize: number;

  @ApiProperty()
  source: string;

  @ApiProperty({ type: String, nullable: true })
  uploadedByUserId: string | null;

  @ApiPropertyOptional()
  visitDate?: string;

  @ApiPropertyOptional()
  summary?: string;

  @ApiProperty()
  createdAt: string;
}

export class MedicalHistoryRecordUploadResponse extends MedicalHistoryRecordResponse {
  @ApiProperty()
  objectKey: string;

  @ApiProperty()
  uploadUrl: string;

  @ApiProperty()
  uploadExpiresIn: number;
}

export class PrimaryVeterinarianLinkResponse {
  @ApiProperty()
  veterinarianUserId: string;

  @ApiProperty()
  effectiveFrom: string;

  @ApiProperty({ type: String, nullable: true })
  effectiveTo: string | null;
}

// ---------------------------------------------------------------------------
// Clinic content
// ---------------------------------------------------------------------------

export class ClinicStandardHoursResponse {
  @ApiProperty()
  weekday: number;

  @ApiProperty({ type: String, nullable: true })
  opensAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  closesAt: string | null;

  @ApiProperty()
  closed: boolean;
}

export class ClinicHolidayHoursResponse {
  @ApiProperty()
  date: string;

  @ApiProperty({ type: String, nullable: true })
  opensAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  closesAt: string | null;

  @ApiProperty()
  closed: boolean;
}

export class SocialLinksResponse {
  @ApiPropertyOptional()
  facebook?: string;

  @ApiPropertyOptional()
  instagram?: string;

  @ApiPropertyOptional()
  x?: string;

  @ApiPropertyOptional()
  linkedin?: string;
}

export class ClinicHourExceptionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  startsOn: string;

  @ApiProperty()
  endsOn: string;

  @ApiProperty({ type: String, nullable: true })
  opensAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  closesAt: string | null;

  @ApiProperty()
  closed: boolean;

  @ApiProperty({ type: String, nullable: true })
  label: string | null;
}

export class EffectiveClinicHoursResponse {
  @ApiProperty()
  date: string;

  @ApiProperty({ type: String, nullable: true })
  opensAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  closesAt: string | null;

  @ApiProperty()
  closed: boolean;

  @ApiProperty({ enum: ['standard', 'exception'] })
  source: 'standard' | 'exception';
}

export class UpcomingClinicExceptionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  startsOn: string;

  @ApiProperty()
  endsOn: string;

  @ApiProperty({ type: String, nullable: true })
  label: string | null;
}

export class MediaImageRenditionResponse {
  @ApiProperty()
  kind: string;

  @ApiProperty()
  url: string;

  @ApiProperty()
  widthPx: number;

  @ApiProperty()
  heightPx: number;
}

export class MediaImageResponse {
  @ApiProperty()
  url: string;

  @ApiProperty({ type: Number, nullable: true })
  widthPx: number | null;

  @ApiProperty({ type: Number, nullable: true })
  heightPx: number | null;

  @ApiProperty({ type: String, nullable: true })
  altText: string | null;

  @ApiProperty()
  decorative: boolean;

  @ApiProperty({ type: () => [MediaImageRenditionResponse] })
  renditions: MediaImageRenditionResponse[];
}

export class ArticleImageResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  role: string;

  @ApiProperty({ type: String, nullable: true })
  url: string | null;

  @ApiProperty({ type: Number, nullable: true })
  widthPx: number | null;

  @ApiProperty({ type: Number, nullable: true })
  heightPx: number | null;

  @ApiProperty({ type: String, nullable: true })
  altText: string | null;

  @ApiProperty({ type: String, nullable: true })
  caption: string | null;

  @ApiProperty()
  decorative: boolean;

  @ApiProperty()
  status: string;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty({ type: () => [MediaImageRenditionResponse] })
  renditions: MediaImageRenditionResponse[];
}

export class ClinicHoursResponse {
  @ApiProperty()
  timezone: string;

  @ApiProperty()
  openNow: boolean;

  @ApiProperty({ type: () => [ClinicStandardHoursResponse] })
  standard: ClinicStandardHoursResponse[];

  @ApiProperty({ type: () => [ClinicHolidayHoursResponse] })
  holidays: ClinicHolidayHoursResponse[];

  @ApiProperty({ type: () => [ClinicHourExceptionResponse] })
  exceptions: ClinicHourExceptionResponse[];

  @ApiProperty({ type: () => EffectiveClinicHoursResponse })
  effectiveToday: EffectiveClinicHoursResponse;

  @ApiProperty({ type: () => [UpcomingClinicExceptionResponse] })
  upcomingExceptions: UpcomingClinicExceptionResponse[];
}

export class ClinicAddressResponse {
  @ApiProperty()
  line1: string;

  @ApiProperty({ type: String, nullable: true })
  line2: string | null;

  @ApiProperty()
  city: string;

  @ApiProperty({ type: String, nullable: true })
  region: string | null;

  @ApiProperty({ type: String, nullable: true })
  postalCode: string | null;

  @ApiProperty()
  country: string;
}

export class ClinicContactResponse {
  @ApiProperty()
  name: string;

  @ApiProperty({ type: () => ClinicAddressResponse })
  address: ClinicAddressResponse;

  @ApiProperty()
  mainPhone: string;

  @ApiProperty()
  emergencyPhone: string;

  @ApiProperty({ type: String, nullable: true })
  email: string | null;

  @ApiProperty({ type: String, nullable: true })
  whatsappDisplay: string | null;

  @ApiProperty({ type: String, nullable: true })
  mapUrl: string | null;

  @ApiPropertyOptional({ type: () => SocialLinksResponse })
  socialLinks: SocialLinksResponse | null;
}

export class ServiceSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  summary: string;

  @ApiProperty({ type: String, nullable: true })
  baselinePrice: string | null;

  @ApiProperty({ type: String, nullable: true })
  currency: string | null;

  @ApiProperty()
  category: string;

  @ApiProperty()
  featured: boolean;

  @ApiPropertyOptional({ type: () => MediaImageResponse })
  image: MediaImageResponse | null;
}

export class ServiceDetailResponse extends ServiceSummaryResponse {
  @ApiProperty({ type: String, nullable: true })
  descriptionMd: string | null;

  @ApiProperty()
  requiresAppointment: boolean;
}

export class StaffProfileResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: [String] })
  credentials: string[];

  @ApiProperty({ type: [String] })
  accreditations: string[];

  @ApiProperty({ type: String, nullable: true })
  bioMd: string | null;

  @ApiProperty({ type: String, nullable: true })
  photoUrl: string | null;

  @ApiPropertyOptional({ type: () => MediaImageResponse })
  photo: MediaImageResponse | null;

  @ApiProperty({ type: [String] })
  specialisms: string[];
}

export class ClinicDocumentSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  category: string | null;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  byteSize: number;

  @ApiProperty()
  updatedAt: string;
}

export class ClinicDocumentDownloadResponse {
  @ApiProperty()
  downloadUrl: string;

  @ApiProperty()
  expiresAt: string;
}

// ---------------------------------------------------------------------------
// Commerce
// ---------------------------------------------------------------------------

export class ShippingAddressResponse {
  @ApiProperty()
  line1: string;

  @ApiPropertyOptional({ nullable: true })
  line2?: string | null;

  @ApiProperty()
  city: string;

  @ApiPropertyOptional({ nullable: true })
  region?: string | null;

  @ApiPropertyOptional({ nullable: true })
  postalCode?: string | null;

  @ApiProperty()
  country: string;
}

export class ProductCategoryRefResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;
}

export class ProductVariantResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  sku: string;

  @ApiProperty()
  price: string;

  @ApiProperty({ type: String, nullable: true })
  compareAtPrice: string | null;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  availableQuantity: number;

  @ApiProperty()
  stockReserved: number;

  @ApiProperty()
  isDefault: boolean;

  @ApiProperty()
  active: boolean;

  @ApiProperty({ type: Number, nullable: true })
  weightGrams: number | null;

  @ApiPropertyOptional({ type: () => [ProductVariantOptionValueResponse] })
  optionValues?: ProductVariantOptionValueResponse[];
}

export class ProductVariantOptionValueResponse {
  @ApiProperty()
  optionId: string;

  @ApiProperty()
  optionName: string;

  @ApiProperty()
  optionValueId: string;

  @ApiProperty()
  value: string;
}

export class ProductMediaResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  url: string;

  @ApiProperty({ type: Number, nullable: true })
  widthPx: number | null;

  @ApiProperty({ type: Number, nullable: true })
  heightPx: number | null;

  @ApiProperty({ type: String, nullable: true })
  altText: string | null;

  @ApiPropertyOptional()
  decorative?: boolean;

  @ApiPropertyOptional()
  status?: string;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  primary: boolean;
}

export class ProductOptionValueResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  value: string;

  @ApiProperty()
  position: number;
}

export class ProductOptionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  position: number;

  @ApiProperty({ type: () => [ProductOptionValueResponse] })
  values: ProductOptionValueResponse[];
}

export class ProductFacetsResponse {
  @ApiProperty({ type: [String] })
  petTypes: string[];

  @ApiProperty({ type: [String] })
  lifeStages: string[];

  @ApiProperty({ type: [String] })
  conditions: string[];
}

export class ProductSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  categoryId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  summary: string;

  @ApiProperty()
  productType: string;

  @ApiProperty()
  isVirtual: boolean;

  @ApiProperty()
  isDownloadable: boolean;

  @ApiProperty()
  requiresPrescription: boolean;

  @ApiProperty()
  featured: boolean;

  @ApiProperty()
  purchasable: boolean;

  @ApiProperty({ type: String, nullable: true })
  fromPrice: string | null;

  @ApiProperty({ type: String, nullable: true })
  currency: string | null;

  @ApiProperty({ type: String, nullable: true })
  externalUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  buttonText: string | null;

  @ApiProperty({ type: () => ProductCategoryRefResponse })
  category: ProductCategoryRefResponse;

  @ApiPropertyOptional({ type: () => ProductMediaResponse, nullable: true })
  primaryImage?: ProductMediaResponse | null;
}

export class ProductMemberResponse {
  @ApiProperty()
  productId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  summary: string;

  @ApiProperty({ type: String, nullable: true })
  fromPrice: string | null;

  @ApiProperty()
  sortOrder: number;
}

export class ProductSlotOptionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  productId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ type: String, nullable: true })
  variantId: string | null;

  @ApiProperty()
  quantity: number;

  @ApiProperty({ type: String, nullable: true })
  priceOverride: string | null;
}

export class ProductSlotResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty()
  position: number;

  @ApiProperty()
  minSelect: number;

  @ApiProperty()
  maxSelect: number;

  @ApiProperty({ type: () => [ProductSlotOptionResponse] })
  options: ProductSlotOptionResponse[];
}

export class ProductDetailResponse extends ProductSummaryResponse {
  @ApiProperty({ type: String, nullable: true })
  descriptionMd: string | null;

  @ApiProperty()
  requiresPetClaim: boolean;

  @ApiProperty({ type: String, nullable: true })
  pricingMode: string | null;

  @ApiProperty()
  published: boolean;

  @ApiProperty({ type: () => ProductFacetsResponse })
  facets: ProductFacetsResponse;

  @ApiProperty({ type: () => [ProductVariantResponse] })
  variants: ProductVariantResponse[];

  @ApiPropertyOptional({ type: () => [ProductMediaResponse] })
  media?: ProductMediaResponse[];

  @ApiPropertyOptional({ type: () => [ProductOptionResponse] })
  options?: ProductOptionResponse[];

  @ApiProperty({ type: () => [ProductMemberResponse] })
  members: ProductMemberResponse[];

  @ApiProperty({ type: () => [ProductSlotResponse] })
  slots: ProductSlotResponse[];
}

// ---------------------------------------------------------------------------
// M12 catalog onboarding
// ---------------------------------------------------------------------------

export class SellabilityBlockerResponse {
  @ApiProperty()
  code: string;

  @ApiPropertyOptional()
  field?: string;

  @ApiProperty()
  message: string;
}

export class AdminDownloadFileResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  productId: string;

  @ApiProperty()
  fileName: string;

  @ApiProperty()
  objectKey: string;

  @ApiProperty()
  fileSizeBytes: number;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  createdAt: string;
}

export class AdminProductSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  productType: string;

  @ApiProperty()
  catalogStatus: string;

  @ApiProperty()
  published: boolean;

  @ApiProperty({ type: () => ProductCategoryRefResponse })
  category: ProductCategoryRefResponse;

  @ApiProperty({ type: String, nullable: true })
  fromPrice: string | null;

  @ApiProperty({ type: String, nullable: true })
  currency: string | null;

  @ApiProperty()
  variantCount: number;

  @ApiPropertyOptional({ type: () => ProductMediaResponse, nullable: true })
  primaryImage: ProductMediaResponse | null;

  @ApiProperty()
  blockerCount: number;

  @ApiProperty()
  updatedAt: string;
}

export class AdminProductDetailResponse extends ProductDetailResponse {
  @ApiProperty()
  catalogStatus: string;

  @ApiProperty({ type: String, nullable: true })
  publishedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  archivedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  reviewRequestedAt: string | null;

  @ApiProperty({ type: () => [AdminDownloadFileResponse] })
  downloadFiles: AdminDownloadFileResponse[];

  @ApiProperty({ type: () => [SellabilityBlockerResponse] })
  blockers: SellabilityBlockerResponse[];
}

export class StockMovementResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  variantId: string;

  @ApiProperty()
  delta: number;

  @ApiProperty()
  resultingQuantity: number;

  @ApiProperty()
  reasonCode: string;

  @ApiProperty({ type: String, nullable: true })
  note: string | null;

  @ApiProperty({ type: String, nullable: true })
  actorUserId: string | null;

  @ApiProperty()
  createdAt: string;
}

export class ProductVariantStockAdjustmentResponse {
  @ApiProperty({ type: () => ProductVariantResponse })
  variant: ProductVariantResponse;

  @ApiProperty({ type: () => StockMovementResponse })
  movement: StockMovementResponse;
}

export class ProductCategoryTreeNodeResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  productCount: number;

  @ApiProperty({ type: () => [ProductCategoryTreeNodeResponse] })
  children: ProductCategoryTreeNodeResponse[];
}

export class AdminProductCategoryResponse extends ProductCategoryTreeNodeResponse {
  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  parentId: string | null;
}

export class CatalogFacetResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  facetType: string;

  @ApiProperty()
  value: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  active: boolean;
}

export class CatalogSellabilityReportItemResponse {
  @ApiProperty()
  productId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  catalogStatus: string;

  @ApiProperty({ type: () => [SellabilityBlockerResponse] })
  blockers: SellabilityBlockerResponse[];
}

export class PublishProductResponse {
  @ApiProperty({ type: () => AdminProductDetailResponse })
  product: AdminProductDetailResponse;

  @ApiProperty({ type: () => [SellabilityBlockerResponse] })
  blockers: SellabilityBlockerResponse[];
}

export class MediaUrlResponse {
  @ApiProperty()
  url: string;

  @ApiProperty()
  expiresIn: number;
}

export class PresignedMediaUploadResponse {
  @ApiProperty()
  objectKey: string;

  @ApiProperty()
  uploadUrl: string;

  @ApiProperty()
  expiresIn: number;
}

export class CartItemComponentResponse {
  @ApiProperty()
  slotId: string;

  @ApiProperty()
  productId: string;

  @ApiProperty()
  variantId: string;

  @ApiProperty()
  quantity: number;
}

export class CartItemResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  productId: string;

  @ApiProperty({ type: String, nullable: true })
  variantId: string | null;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ type: String, nullable: true })
  variantName: string | null;

  @ApiProperty()
  productType: string;

  @ApiProperty()
  requiresPrescription: boolean;

  @ApiProperty()
  quantity: number;

  @ApiProperty()
  unitPrice: string;

  @ApiProperty()
  lineTotal: string;

  @ApiProperty()
  currency: string;

  @ApiProperty({ type: String, nullable: true })
  petId: string | null;

  @ApiProperty()
  addedAt: string;

  @ApiProperty({ type: () => [CartItemComponentResponse] })
  components: CartItemComponentResponse[];
}

export class CartResponse {
  @ApiProperty({ type: String, nullable: true })
  id: string | null;

  @ApiProperty()
  status: string;

  @ApiProperty()
  itemCount: number;

  @ApiProperty()
  subtotal: string;

  @ApiProperty()
  currency: string;

  @ApiProperty({ type: () => [CartItemResponse] })
  items: CartItemResponse[];
}

export class QuoteLineResponse {
  @ApiProperty({ type: String, nullable: true })
  variantId: string | null;

  @ApiProperty()
  quantity: number;

  @ApiProperty()
  unitPrice: string;

  @ApiProperty()
  lineTotal: string;
}

export class CheckoutBlockerResponse {
  @ApiProperty()
  code: string;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional({ nullable: true })
  lineId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  petId?: string | null;
}

export class QuoteResponse {
  @ApiProperty()
  fulfilmentMethod: string;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  subtotal: string;

  @ApiProperty()
  taxTotal: string;

  @ApiProperty()
  shippingTotal: string;

  @ApiProperty()
  grandTotal: string;

  @ApiProperty({ type: () => [QuoteLineResponse] })
  lines: QuoteLineResponse[];

  @ApiProperty({ type: () => [CheckoutBlockerResponse] })
  checkoutBlockers: CheckoutBlockerResponse[];
}

export class OrderItemResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  productId: string;

  @ApiProperty({ type: String, nullable: true })
  variantId: string | null;

  @ApiProperty()
  name: string;

  @ApiProperty()
  quantity: number;

  @ApiProperty()
  unitPrice: string;

  @ApiProperty()
  lineTotal: string;

  @ApiProperty({ type: String, nullable: true })
  petId: string | null;

  @ApiProperty({ type: () => [CartItemComponentResponse] })
  components: CartItemComponentResponse[];
}

export class OrderDownloadGrantResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  productId: string;

  @ApiProperty()
  downloadsUsed: number;

  @ApiProperty({ type: Number, nullable: true })
  maxDownloads: number | null;

  @ApiProperty({ type: String, nullable: true })
  expiresAt: string | null;

  @ApiProperty()
  revoked: boolean;
}

export class FulfilmentResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  method: string;

  @ApiProperty()
  status: string;

  @ApiProperty({ type: String, nullable: true })
  carrier: string | null;

  @ApiProperty({ type: String, nullable: true })
  trackingNumber: string | null;

  @ApiProperty({ type: String, nullable: true })
  trackingUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  pickupCode: string | null;

  @ApiProperty({ type: String, nullable: true })
  collectedBy: string | null;

  @ApiProperty()
  pickupVerified: boolean;

  @ApiProperty({ type: String, nullable: true })
  estimatedReadyAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  packedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  shippedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  readyAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  pickedUpAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  completedAt: string | null;
}

export class PaymentResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  gateway: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  amount: string;

  @ApiProperty()
  currency: string;

  @ApiProperty({ type: String, nullable: true })
  gatewayPaymentRef: string | null;

  @ApiProperty({ type: String, nullable: true })
  checkoutUrl: string | null;

  @ApiProperty()
  refundedAmount: string;

  @ApiProperty({ type: String, nullable: true })
  failureCode: string | null;

  @ApiProperty({ type: String, nullable: true })
  failureReason: string | null;

  @ApiProperty({ type: String, nullable: true })
  capturedAt: string | null;
}

export class OrderResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  subtotal: string;

  @ApiProperty()
  taxTotal: string;

  @ApiProperty()
  shippingTotal: string;

  @ApiProperty()
  grandTotal: string;

  @ApiProperty()
  fulfilmentMethod: string;

  @ApiPropertyOptional({
    type: () => ShippingAddressResponse,
    nullable: true,
  })
  shippingAddress: ShippingAddressResponse | null;

  @ApiProperty({ type: String, nullable: true })
  prescriptionStatus: string | null;

  @ApiProperty({ type: String, nullable: true })
  paymentUrl: string | null;

  @ApiProperty()
  hasRxLines: boolean;

  @ApiProperty({ type: String, nullable: true })
  reservationExpiresAt: string | null;

  @ApiProperty()
  refundedTotal: string;

  @ApiProperty()
  placedAt: string;

  @ApiProperty()
  updatedAt: string;

  @ApiProperty({ type: () => [OrderItemResponse] })
  items: OrderItemResponse[];

  @ApiPropertyOptional({ type: () => FulfilmentResponse, nullable: true })
  fulfilment: FulfilmentResponse | null;

  @ApiPropertyOptional({ type: () => PaymentResponse, nullable: true })
  payment: PaymentResponse | null;

  @ApiProperty({ type: () => [OrderDownloadGrantResponse] })
  downloads: OrderDownloadGrantResponse[];
}

export class PaymentWebhookAckResponse {
  @ApiProperty()
  received: boolean;

  @ApiProperty()
  duplicate: boolean;

  @ApiPropertyOptional()
  ignored?: boolean;
}

export class OrderRefundResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  paymentId: string;

  @ApiProperty()
  orderId: string;

  @ApiProperty()
  amount: string;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  reason: string;

  @ApiProperty()
  status: string;

  @ApiProperty({ type: String, nullable: true })
  providerRef: string | null;

  @ApiProperty({ type: String, nullable: true })
  failureReason: string | null;

  @ApiProperty()
  requestedBy: string;

  @ApiProperty()
  createdAt: string;

  @ApiProperty({ type: String, nullable: true })
  processedAt: string | null;
}

export class AdminOrderSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  userId: string;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  grandTotal: string;

  @ApiProperty()
  refundedTotal: string;

  @ApiProperty()
  fulfilmentMethod: string;

  @ApiProperty({ type: String, nullable: true })
  paymentStatus: string | null;

  @ApiProperty({ type: String, nullable: true })
  fulfilmentStatus: string | null;

  @ApiProperty()
  hasRxLines: boolean;

  @ApiProperty()
  itemCount: number;

  @ApiProperty()
  placedAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class FulfilmentEventResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  fulfilmentId: string;

  @ApiProperty()
  fromStatus: string;

  @ApiProperty()
  toStatus: string;

  @ApiProperty({ type: String, nullable: true })
  actorUserId: string | null;

  @ApiProperty({ nullable: true, type: Object })
  metadata: Record<string, unknown> | null;

  @ApiProperty()
  createdAt: string;
}

export class AdminOrderDetailResponse extends AdminOrderSummaryResponse {
  @ApiProperty()
  subtotal: string;

  @ApiProperty()
  taxTotal: string;

  @ApiProperty()
  shippingTotal: string;

  @ApiPropertyOptional({
    type: () => ShippingAddressResponse,
    nullable: true,
  })
  shippingAddress: ShippingAddressResponse | null;

  @ApiProperty({ type: String, nullable: true })
  prescriptionStatus: string | null;

  @ApiProperty({ type: String, nullable: true })
  reservationExpiresAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  paidAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  cancelledAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  cancelReason: string | null;

  @ApiProperty({ type: () => [OrderItemResponse] })
  items: OrderItemResponse[];

  @ApiPropertyOptional({ type: () => PaymentResponse, nullable: true })
  payment: PaymentResponse | null;

  @ApiProperty({ type: () => [OrderRefundResponse] })
  refunds: OrderRefundResponse[];

  @ApiProperty({ type: () => [FulfilmentResponse] })
  fulfilments: FulfilmentResponse[];

  @ApiProperty({ type: () => [FulfilmentEventResponse] })
  fulfilmentEvents: FulfilmentEventResponse[];
}

export class FulfilmentPickComponentResponse {
  @ApiProperty()
  productId: string;

  @ApiProperty()
  variantId: string;

  @ApiProperty()
  quantity: number;
}

export class FulfilmentPickItemResponse {
  @ApiProperty()
  orderItemId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  quantity: number;

  @ApiProperty({ type: () => [FulfilmentPickComponentResponse] })
  components: FulfilmentPickComponentResponse[];
}

export class FulfilmentQueueItemResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  orderId: string;

  @ApiProperty()
  orderStatus: string;

  @ApiProperty()
  method: string;

  @ApiProperty()
  status: string;

  @ApiProperty({ type: String, nullable: true })
  trackingNumber: string | null;

  @ApiProperty({ type: String, nullable: true })
  trackingUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  collectedBy: string | null;

  @ApiProperty()
  pickupVerified: boolean;

  @ApiProperty()
  createdAt: string;

  @ApiProperty({ type: () => [FulfilmentPickItemResponse] })
  items: FulfilmentPickItemResponse[];
}

export class FulfilmentTransitionResponse extends FulfilmentQueueItemResponse {
  @ApiProperty()
  fromStatus: string;
}

export class DownloadFileGrantResponse {
  @ApiProperty()
  grantId: string;

  @ApiProperty()
  fileName: string;

  @ApiProperty()
  fileSizeBytes: number;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  downloadsUsed: number;

  @ApiProperty({ type: Number, nullable: true })
  maxDownloads: number | null;

  @ApiProperty({ type: Number, nullable: true })
  remainingDownloads: number | null;

  @ApiProperty({ type: String, nullable: true })
  expiresAt: string | null;

  @ApiProperty()
  revoked: boolean;
}

export class DownloadUrlResponse {
  @ApiProperty()
  grantId: string;

  @ApiProperty()
  fileName: string;

  @ApiProperty()
  url: string;

  @ApiProperty()
  expiresIn: number;
}

export class SubscriptionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  productId: string;

  @ApiProperty()
  productName: string;

  @ApiProperty()
  variantId: string;

  @ApiProperty()
  variantName: string;

  @ApiProperty({ type: String, nullable: true })
  petId: string | null;

  @ApiProperty()
  frequency: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  nextOrderAt: string;

  @ApiProperty({ type: String, nullable: true })
  cancelReason: string | null;

  @ApiProperty()
  hasAuthorization: boolean;

  @ApiProperty()
  renewalAttempts: number;

  @ApiProperty({ type: String, nullable: true })
  nextRetryAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  lastFailureReason: string | null;

  @ApiProperty({ type: String, nullable: true })
  activatedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  pausedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  cancelledAt: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class DownloadFileUploadResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  productId: string;

  @ApiProperty()
  fileName: string;

  @ApiProperty()
  objectKey: string;

  @ApiProperty()
  fileSizeBytes: number;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  uploadUrl: string;

  @ApiProperty()
  uploadExpiresIn: number;
}

// ---------------------------------------------------------------------------
// Pharmacy
// ---------------------------------------------------------------------------

export class PrescriptionDecisionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  prescriptionRequestId: string;

  @ApiProperty({ enum: ['approve', 'reject', 'query'] })
  decision: 'approve' | 'reject' | 'query';

  @ApiProperty({ type: String, nullable: true })
  reasonCode: string | null;

  @ApiProperty({ type: String, nullable: true })
  reasonText: string | null;

  @ApiProperty()
  decidedBy: string;

  @ApiProperty()
  decidedAt: string;
}

export class PrescriptionRequestResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  orderId: string;

  @ApiProperty({ type: [String] })
  orderItemIds: string[];

  @ApiProperty()
  userId: string;

  @ApiProperty()
  petId: string;

  @ApiProperty()
  veterinarianUserId: string;

  @ApiProperty({ enum: ['pending', 'approved', 'rejected', 'queried'] })
  status: string;

  @ApiProperty({ type: String, nullable: true })
  ownerNote: string | null;

  @ApiProperty()
  requestedAt: string;

  @ApiProperty({ type: String, nullable: true })
  decidedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  decidedBy: string | null;

  @ApiProperty()
  createdAt: string;
}

export class PrescriptionQueueItemResponse extends PrescriptionRequestResponse {
  @ApiPropertyOptional()
  petName?: string;

  @ApiPropertyOptional()
  clientName?: string;
}

export class PrescriptionPetRefResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class PrescriptionClientRefResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  displayName: string;
}

export class PrescriptionOwnerResponseResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  prescriptionRequestId: string;

  @ApiProperty()
  userId: string;

  @ApiProperty()
  body: string;

  @ApiProperty()
  createdAt: string;
}

export class PrescriptionAuditEntryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  prescriptionRequestId: string;

  @ApiProperty()
  actorUserId: string;

  @ApiProperty({
    description:
      'Known actions: viewed, decision_recorded, queue_claimed, exported, client_responded.',
  })
  action: string;

  @ApiPropertyOptional({ type: Object, nullable: true })
  details: unknown;

  @ApiProperty({ type: String, nullable: true })
  requestId: string | null;

  @ApiProperty()
  createdAt: string;
}

export class PrescriptionRequestDetailResponse extends PrescriptionRequestResponse {
  @ApiProperty({ type: () => PrescriptionPetRefResponse })
  pet: PrescriptionPetRefResponse;

  @ApiPropertyOptional({ type: () => PrescriptionClientRefResponse })
  client?: PrescriptionClientRefResponse;

  @ApiProperty({ type: () => [PrescriptionDecisionResponse] })
  decisions: PrescriptionDecisionResponse[];

  @ApiPropertyOptional({ type: () => [PrescriptionOwnerResponseResponse] })
  responses?: PrescriptionOwnerResponseResponse[];

  @ApiPropertyOptional({ nullable: true })
  latestResponseAt?: string | null;
}

// ---------------------------------------------------------------------------
// Publishing
// ---------------------------------------------------------------------------

export class ArticleCategoryRefResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;
}

export class ArticleTagRefResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;
}

export class ArticleAuthorResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty()
  title: string;
}

export class ArticleSeoResponse {
  @ApiProperty({ type: String, nullable: true })
  metaTitle: string | null;

  @ApiProperty({ type: String, nullable: true })
  metaDescription: string | null;

  @ApiProperty({ type: String, nullable: true })
  canonicalPath: string | null;

  @ApiProperty()
  noIndex: boolean;
}

export class ArticleSummaryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: String, nullable: true })
  excerpt: string | null;

  @ApiProperty({ type: String, nullable: true })
  coverObjectKey: string | null;

  @ApiProperty({ type: String, nullable: true })
  coverUrl: string | null;

  @ApiProperty()
  status: string;

  @ApiPropertyOptional({ type: () => ArticleCategoryRefResponse })
  category: ArticleCategoryRefResponse | null;

  @ApiProperty({ type: () => [ArticleTagRefResponse] })
  tags: ArticleTagRefResponse[];

  @ApiPropertyOptional({ type: () => ArticleAuthorResponse })
  author: ArticleAuthorResponse | null;

  @ApiProperty({ type: String, nullable: true })
  publishedAt: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class ArticleDetailResponse extends ArticleSummaryResponse {
  @ApiProperty()
  bodyMd: string;

  @ApiPropertyOptional({ type: () => ArticleSeoResponse })
  seo: ArticleSeoResponse | null;

  @ApiProperty({ type: () => [ArticleSummaryResponse] })
  related: ArticleSummaryResponse[];

  @ApiProperty({ type: () => [ArticleImageResponse] })
  images: ArticleImageResponse[];
}

export class CategoryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty()
  sortOrder: number;
}

export class TagResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;
}

export class NewsletterSubscriptionResponse {
  @ApiProperty()
  email: string;

  @ApiProperty()
  status: string;
}

export class NewsletterActionResponse {
  @ApiProperty({ enum: ['unsubscribed'] })
  status: 'unsubscribed';
}

export class ArticleSlugRedirectResponse {
  @ApiProperty()
  oldSlug: string;

  @ApiProperty()
  canonicalSlug: string;
}

export class NewsletterAdminSubscriberResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  status: string;

  @ApiProperty({ type: String, nullable: true })
  source: string | null;

  @ApiProperty()
  consentedAt: string;

  @ApiProperty({ type: String, nullable: true })
  confirmedAt: string | null;

  @ApiProperty()
  createdAt: string;
}

export class NewsletterAdminCountsResponse {
  @ApiProperty()
  pending: number;

  @ApiProperty()
  confirmed: number;

  @ApiProperty()
  unsubscribed: number;

  @ApiProperty()
  total: number;
}

export class NewsletterAdminMetaResponse extends ResponseMetaResponse {
  @ApiProperty({ type: () => NewsletterAdminCountsResponse })
  counts: NewsletterAdminCountsResponse;
}

// ---------------------------------------------------------------------------
// Notifications / email deliveries
// ---------------------------------------------------------------------------

export class NotificationDeliveryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  templateId: string;

  @ApiProperty()
  toAddress: string;

  @ApiProperty()
  subject: string;

  @ApiProperty({
    enum: ['queued', 'sending', 'failed', 'sent', 'dead', 'suppressed'],
  })
  status: string;

  @ApiProperty()
  attempts: number;

  @ApiProperty()
  nextAttemptAt: string;

  @ApiProperty({ type: String, nullable: true })
  providerMessageId: string | null;

  @ApiProperty({ type: String, nullable: true })
  lastError: string | null;

  @ApiProperty({ type: String, nullable: true })
  correlationType: string | null;

  @ApiProperty({ type: String, nullable: true })
  correlationId: string | null;

  @ApiProperty({ type: String, nullable: true })
  eventId: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty({ type: String, nullable: true })
  sentAt: string | null;
}

// ---------------------------------------------------------------------------
// Operations / observability
// ---------------------------------------------------------------------------

export class AuditLogEntryResponse {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: String, nullable: true })
  actorUserId: string | null;

  @ApiPropertyOptional({ type: [String] })
  actorRoles?: string[];

  @ApiProperty()
  action: string;

  @ApiProperty()
  entityType: string;

  @ApiProperty({ type: String, nullable: true })
  entityId: string | null;

  @ApiPropertyOptional({ nullable: true })
  requestId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  ipHash?: string | null;

  @ApiPropertyOptional({ type: () => Object, nullable: true })
  diff?: unknown;

  @ApiProperty()
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Operations - alerts, dashboard, shared inbox (M10)
// ---------------------------------------------------------------------------

export class AlertResponse {
  @ApiProperty() id: string;
  @ApiProperty() type: string;
  @ApiProperty({ enum: ['info', 'warning', 'critical'] }) severity: string;
  @ApiProperty({ enum: ['open', 'acknowledged', 'resolved'] }) status: string;
  @ApiProperty() title: string;
  @ApiProperty() summary: string;
  @ApiProperty() sourceType: string;
  @ApiProperty() sourceId: string;
  @ApiPropertyOptional({ type: () => Object, nullable: true })
  payload?: unknown;
  @ApiProperty() repeatCount: number;
  @ApiProperty() firstSeenAt: string;
  @ApiProperty() lastSeenAt: string;
  @ApiProperty() createdAt: string;
  @ApiProperty({ nullable: true }) acknowledgedBy: string | null;
  @ApiProperty({ nullable: true }) acknowledgedAt: string | null;
  @ApiProperty({ nullable: true }) resolvedBy: string | null;
  @ApiProperty({ nullable: true }) resolvedAt: string | null;
}

export class DashboardAlertCountsResponse {
  @ApiProperty() info: number;
  @ApiProperty() warning: number;
  @ApiProperty() critical: number;
  @ApiProperty() total: number;
}

export class DashboardIntakeCountsResponse {
  @ApiProperty() newAppointmentRequests: number;
  @ApiProperty() intakeAwaitingTriage: number;
  @ApiProperty() newHistoryUploads: number;
}

export class DashboardPharmacyCountsResponse {
  @ApiProperty() pending: number;
  @ApiProperty() queried: number;
  @ApiProperty({ nullable: true }) oldestPendingAgeSeconds: number | null;
}

export class DashboardOrderCountsResponse {
  @ApiProperty() awaitingPrescription: number;
  @ApiProperty() awaitingPayment: number;
  @ApiProperty() awaitingFulfilment: number;
}

export class DashboardInventoryCountsResponse {
  @ApiProperty() lowStock: number;
}

export class DashboardInboxCountsResponse {
  @ApiProperty() activeHandoffs: number;
  @ApiProperty() unclaimedHandoffs: number;
}

export class DashboardNotificationCountsResponse {
  @ApiProperty() failuresLast24h: number;
}

export class DashboardNewsletterCountsResponse {
  @ApiProperty() pending: number;
  @ApiProperty() confirmed: number;
}

export class DashboardResponse {
  @ApiProperty({ type: () => DashboardAlertCountsResponse })
  alerts: DashboardAlertCountsResponse;
  @ApiProperty({ type: () => DashboardIntakeCountsResponse })
  intake: DashboardIntakeCountsResponse;
  @ApiProperty({ type: () => DashboardPharmacyCountsResponse })
  pharmacy: DashboardPharmacyCountsResponse;
  @ApiProperty({ type: () => DashboardOrderCountsResponse })
  orders: DashboardOrderCountsResponse;
  @ApiProperty({ type: () => DashboardInventoryCountsResponse })
  inventory: DashboardInventoryCountsResponse;
  @ApiProperty({ type: () => DashboardInboxCountsResponse })
  inbox: DashboardInboxCountsResponse;
  @ApiProperty({ type: () => DashboardNotificationCountsResponse })
  notifications: DashboardNotificationCountsResponse;
  @ApiProperty({ type: () => DashboardNewsletterCountsResponse })
  newsletter: DashboardNewsletterCountsResponse;
  @ApiProperty() generatedAt: string;
  @ApiProperty() cacheTtlSeconds: number;
}

export class InboxHandoffResponse {
  @ApiProperty() id: string;
  @ApiProperty() status: string;
  @ApiProperty() provider: string;
  @ApiProperty({ nullable: true }) claimedBy: string | null;
  @ApiProperty({ nullable: true }) claimedAt: string | null;
  @ApiProperty() requestedAt: string;
}

export class InboxConversationResponse {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ['bot', 'waiting', 'claimed', 'closed'] }) state: string;
  @ApiProperty() rawStatus: string;
  @ApiProperty() channel: string;
  @ApiProperty({ nullable: true }) contactName: string | null;
  @ApiProperty() contactIdentity: string;
  @ApiProperty() emergencyFlag: boolean;
  @ApiProperty() lastInboundAt: string;
  @ApiProperty({ nullable: true }) lastOutboundAt: string | null;
  @ApiProperty() lastMessageSeq: number;
  @ApiPropertyOptional({ type: () => InboxHandoffResponse, nullable: true })
  handoff?: InboxHandoffResponse | null;
  @ApiProperty({ nullable: true }) assigneeUserId: string | null;
  @ApiProperty({ nullable: true }) sessionStatus: string | null;
  @ApiProperty({ nullable: true }) clientType: string | null;
  @ApiProperty({ nullable: true }) clientId: string | null;
  @ApiProperty({ nullable: true }) userId: string | null;
}

export class InboxConversationDetailResponse extends InboxConversationResponse {}

export class InboxMessageResponse {
  @ApiProperty() id: string;
  @ApiProperty() conversationSeq: number;
  @ApiProperty() seq: number;
  @ApiProperty({ enum: ['inbound', 'outbound'] }) direction: string;
  @ApiProperty() senderType: string;
  @ApiProperty({ nullable: true }) senderUserId: string | null;
  @ApiProperty() frameType: string;
  @ApiProperty({ enum: ['client', 'internal'] }) visibility: string;
  @ApiProperty() body: string;
  @ApiProperty() createdAt: string;
}

export class InboxNoteResponse extends InboxMessageResponse {}

// ---------------------------------------------------------------------------
// M13 back-office administration
// ---------------------------------------------------------------------------

export class MediaUploadTicketResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  objectKey: string;

  @ApiProperty()
  uploadUrl: string;

  @ApiProperty()
  expiresIn: number;
}

export class UploadTicketResponse {
  @ApiProperty()
  objectKey: string;

  @ApiProperty()
  uploadUrl: string;

  @ApiProperty()
  expiresIn: number;
}

export class AdminServiceResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  summary: string;

  @ApiProperty({ type: String, nullable: true })
  descriptionMd: string | null;

  @ApiProperty({ type: String, nullable: true })
  baselinePrice: string | null;

  @ApiProperty({ type: String, nullable: true })
  currency: string | null;

  @ApiProperty()
  category: string;

  @ApiProperty()
  featured: boolean;

  @ApiProperty()
  requiresAppointment: boolean;

  @ApiProperty()
  published: boolean;

  @ApiProperty()
  sortOrder: number;

  @ApiPropertyOptional({ type: () => MediaImageResponse })
  image: MediaImageResponse | null;

  @ApiPropertyOptional({ nullable: true })
  imageStatus?: string | null;
}

export class AdminStaffProfileResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  userId: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: [String] })
  credentials: string[];

  @ApiProperty({ type: [String] })
  accreditations: string[];

  @ApiProperty({ type: String, nullable: true })
  bioMd: string | null;

  @ApiProperty({ type: [String] })
  specialisms: string[];

  @ApiProperty()
  published: boolean;

  @ApiProperty()
  sortOrder: number;

  @ApiPropertyOptional({ type: () => MediaImageResponse })
  photo: MediaImageResponse | null;

  @ApiProperty({ type: String, nullable: true })
  photoStatus: string | null;
}

export class AdminHourExceptionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  startsOn: string;

  @ApiProperty()
  endsOn: string;

  @ApiProperty({ type: String, nullable: true })
  opensAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  closesAt: string | null;

  @ApiProperty()
  closed: boolean;

  @ApiProperty({ type: String, nullable: true })
  label: string | null;
}

export class AdminClinicHoursResponse {
  @ApiProperty()
  timezone: string;

  @ApiProperty({ type: () => [ClinicStandardHoursResponse] })
  standard: ClinicStandardHoursResponse[];

  @ApiProperty({ type: () => [AdminHourExceptionResponse] })
  exceptions: AdminHourExceptionResponse[];
}

export class AdminClinicContactResponse extends ClinicContactResponse {
  @ApiProperty()
  timezone: string;
}

export class AdminDocumentVersionResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  version: number;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  byteSize: number;

  @ApiProperty()
  createdAt: string;
}

export class AdminDocumentResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  category: string | null;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  byteSize: number;

  @ApiProperty()
  published: boolean;

  @ApiProperty()
  updatedAt: string;

  @ApiProperty({ type: () => [AdminDocumentVersionResponse] })
  versions: AdminDocumentVersionResponse[];
}

export class StaffAccountResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;

  @ApiProperty()
  status: string;

  @ApiProperty({ type: [String] })
  roles: string[];

  @ApiProperty({ type: String, nullable: true })
  lastLoginAt: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty({ type: String, nullable: true })
  staffProfileId: string | null;
}

export class StaffInvitationIssuedResponse {
  @ApiProperty()
  userId: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  expiresAt: string;

  @ApiPropertyOptional()
  invitationUrl?: string;
}
