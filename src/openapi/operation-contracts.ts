import type { Type } from '@nestjs/common';
import {
  AcceptIntakeResultResponse,
  AdminDownloadFileResponse,
  AdminClinicContactResponse,
  AdminClinicHoursResponse,
  AdminDocumentResponse,
  AdminDocumentVersionResponse,
  AdminHourExceptionResponse,
  AdminOrderDetailResponse,
  AdminServiceResponse,
  AdminStaffProfileResponse,
  ArticleImageResponse,
  MediaUploadTicketResponse,
  StaffAccountResponse,
  StaffInvitationIssuedResponse,
  UploadTicketResponse,
  AdminOrderSummaryResponse,
  AdminProductCategoryResponse,
  AdminProductDetailResponse,
  AdminProductSummaryResponse,
  AiDocumentPageResponse,
  AiDocumentSummaryResponse,
  AlertResponse,
  AppointmentRequestResponse,
  ArticleDetailResponse,
  ArticleSlugRedirectResponse,
  ArticleSummaryResponse,
  AuthActionAcceptedResponse,
  AccountDeletionRequestedResponse,
  DataExportQueuedResponse,
  EmailVerifiedResponse,
  NewsletterAdminSubscriberResponse,
  NewsletterAdminMetaResponse,
  AuditLogEntryResponse,
  AuthTokensResponse,
  AuthUserResponse,
  CartResponse,
  CatalogFacetResponse,
  CatalogSellabilityReportItemResponse,
  CategoryResponse,
  ChatMessagesResponse,
  ChatMobileSessionResponse,
  ChatRefreshResponse,
  ChatWebSessionResponse,
  ClinicContactResponse,
  ClinicDocumentDownloadResponse,
  ClinicDocumentSummaryResponse,
  ClinicHoursResponse,
  ClientDetailResponse,
  ClientResponse,
  CreateAppointmentRequestResultResponse,
  CreateIntakeSubmissionResultResponse,
  DashboardResponse,
  DownloadFileGrantResponse,
  DownloadFileUploadResponse,
  DownloadUrlResponse,
  FulfilmentQueueItemResponse,
  FulfilmentTransitionResponse,
  HealthLiveResponse,
  HealthReadyResponse,
  HistoryUploadResponse,
  InboxConversationDetailResponse,
  InboxConversationResponse,
  InboxMessageResponse,
  InboxNoteResponse,
  IntakeStatusResponse,
  IntakeSubmissionResponse,
  MedicalHistoryRecordResponse,
  MedicalHistoryRecordUploadResponse,
  MediaUrlResponse,
  NewsletterActionResponse,
  NewsletterSubscriptionResponse,
  NotificationDeliveryResponse,
  OrderRefundResponse,
  OrderResponse,
  OwnerPetSummaryResponse,
  PaymentWebhookAckResponse,
  PetResponse,
  PrescriptionAuditEntryResponse,
  PrescriptionOwnerResponseResponse,
  PrescriptionQueueItemResponse,
  PrescriptionRequestDetailResponse,
  PrescriptionRequestResponse,
  PrimaryVeterinarianLinkResponse,
  ProductCategoryTreeNodeResponse,
  ProductDetailResponse,
  ProductMediaResponse,
  ProductSummaryResponse,
  ProductVariantResponse,
  ProductVariantStockAdjustmentResponse,
  PublishProductResponse,
  PresignedMediaUploadResponse,
  QuoteResponse,
  ServiceDetailResponse,
  ServiceSummaryResponse,
  SignUploadResultResponse,
  StaffProfileResponse,
  StockMovementResponse,
  SubscriptionResponse,
  TagResponse,
  TelegramAckResponse,
  UploadUrlResponse,
} from './response-models';

/**
 * Shape of the `data` member for a documented 2xx response.
 *
 * - single:    `data` is one model
 * - array:     `data` is an array of the model
 * - paginated: `data` is an array and `meta.pagination` is present
 * - page:      `data` is the model's own page envelope (`{ items, cursor }`)
 * - none:      no response body (204)
 */
export type ResponseShape = 'single' | 'array' | 'paginated' | 'page' | 'none';

export interface OperationContract {
  readonly model?: Type<unknown>;
  readonly shape: ResponseShape;
  /** Custom envelope meta schema (e.g. newsletter counts). */
  readonly metaModel?: Type<unknown>;
  /** Non-envelope success shapes documented specially (M14). */
  readonly raw?: 'redirect' | 'csv';
}

/**
 * The canonical operationId -> response contract map.
 *
 * Every route in the application must appear here. The contract gate fails if
 * a live operation is missing, or if a mapped operation disappears from the
 * live export.
 */
export const OPERATION_CONTRACTS: Readonly<Record<string, OperationContract>> =
  {
    // Health
    healthLive: { model: HealthLiveResponse, shape: 'single' },
    healthReady: { model: HealthReadyResponse, shape: 'single' },

    // Identity
    registerClient: { model: AuthUserResponse, shape: 'single' },
    login: { model: AuthTokensResponse, shape: 'single' },
    refreshToken: { model: AuthTokensResponse, shape: 'single' },
    logout: { shape: 'none' },
    getCurrentUser: { model: AuthUserResponse, shape: 'single' },
    forgotPassword: { model: AuthActionAcceptedResponse, shape: 'single' },
    resetPassword: { shape: 'none' },
    verifyEmail: { model: EmailVerifiedResponse, shape: 'single' },
    resendEmailVerification: {
      model: AuthActionAcceptedResponse,
      shape: 'single',
    },
    requestDataExport: { model: DataExportQueuedResponse, shape: 'single' },
    requestAccountDeletion: {
      model: AccountDeletionRequestedResponse,
      shape: 'single',
    },

    // Clinic content
    getClinicHours: { model: ClinicHoursResponse, shape: 'single' },
    getClinicContact: { model: ClinicContactResponse, shape: 'single' },
    listServices: { model: ServiceSummaryResponse, shape: 'paginated' },
    getService: { model: ServiceDetailResponse, shape: 'single' },
    listStaff: { model: StaffProfileResponse, shape: 'paginated' },
    getStaffProfile: { model: StaffProfileResponse, shape: 'single' },
    listDocuments: {
      model: ClinicDocumentSummaryResponse,
      shape: 'paginated',
    },
    getDocumentDownload: {
      model: ClinicDocumentDownloadResponse,
      shape: 'single',
    },

    // Commerce
    listProducts: { model: ProductSummaryResponse, shape: 'paginated' },
    getProduct: { model: ProductDetailResponse, shape: 'single' },
    getCart: { model: CartResponse, shape: 'single' },
    ensureCart: { model: CartResponse, shape: 'single' },
    clearCart: { shape: 'none' },
    addCartItem: { model: CartResponse, shape: 'single' },
    updateCartItem: { model: CartResponse, shape: 'single' },
    removeCartItem: { shape: 'none' },
    checkoutQuote: { model: QuoteResponse, shape: 'single' },
    checkout: { model: OrderResponse, shape: 'single' },
    listOrders: { model: OrderResponse, shape: 'paginated' },
    getOrder: { model: OrderResponse, shape: 'single' },
    listOrderDownloads: {
      model: DownloadFileGrantResponse,
      shape: 'array',
    },
    issueDownloadUrl: { model: DownloadUrlResponse, shape: 'single' },
    listSubscriptions: { model: SubscriptionResponse, shape: 'array' },
    createSubscription: { model: SubscriptionResponse, shape: 'single' },
    updateSubscription: { model: SubscriptionResponse, shape: 'single' },
    cancelSubscription: { shape: 'none' },
    adminCreateProduct: { model: ProductDetailResponse, shape: 'single' },
    adminUpdateProduct: { model: ProductDetailResponse, shape: 'single' },
    adminCreateDownloadFile: {
      model: DownloadFileUploadResponse,
      shape: 'single',
    },
    receivePaymentWebhook: {
      model: PaymentWebhookAckResponse,
      shape: 'single',
    },
    listAdminOrders: { model: AdminOrderSummaryResponse, shape: 'paginated' },
    getAdminOrder: { model: AdminOrderDetailResponse, shape: 'single' },
    cancelAdminOrder: { model: AdminOrderDetailResponse, shape: 'single' },
    refundAdminOrder: { model: OrderRefundResponse, shape: 'single' },
    listAdminFulfilments: {
      model: FulfilmentQueueItemResponse,
      shape: 'paginated',
    },
    transitionAdminFulfilment: {
      model: FulfilmentTransitionResponse,
      shape: 'single',
    },
    // M12 catalog onboarding
    listAdminProducts: {
      model: AdminProductSummaryResponse,
      shape: 'paginated',
    },
    getCatalogSellabilityReport: {
      model: CatalogSellabilityReportItemResponse,
      shape: 'paginated',
    },
    getAdminProduct: { model: AdminProductDetailResponse, shape: 'single' },
    adminSubmitProductReview: {
      model: AdminProductDetailResponse,
      shape: 'single',
    },
    adminPublishProduct: { model: PublishProductResponse, shape: 'single' },
    adminUnpublishProduct: {
      model: AdminProductDetailResponse,
      shape: 'single',
    },
    adminArchiveProduct: {
      model: AdminProductDetailResponse,
      shape: 'single',
    },
    adminRestoreProduct: {
      model: AdminProductDetailResponse,
      shape: 'single',
    },
    adminCreateProductVariant: {
      model: ProductVariantResponse,
      shape: 'single',
    },
    adminUpdateVariant: { model: ProductVariantResponse, shape: 'single' },
    adminDeactivateVariant: {
      model: ProductVariantResponse,
      shape: 'single',
    },
    adminAdjustVariantStock: {
      model: ProductVariantStockAdjustmentResponse,
      shape: 'single',
    },
    listVariantStockMovements: {
      model: StockMovementResponse,
      shape: 'paginated',
    },
    adminReplaceProductOptions: {
      model: ProductDetailResponse,
      shape: 'single',
    },
    listProductCategories: {
      model: ProductCategoryTreeNodeResponse,
      shape: 'array',
    },
    listAdminProductCategories: {
      model: AdminProductCategoryResponse,
      shape: 'array',
    },
    adminCreateProductCategory: {
      model: AdminProductCategoryResponse,
      shape: 'single',
    },
    adminUpdateProductCategory: {
      model: AdminProductCategoryResponse,
      shape: 'single',
    },
    adminDeleteProductCategory: { shape: 'none' },
    listCatalogFacets: {
      model: CatalogFacetResponse,
      shape: 'array',
    },
    listAdminCatalogFacets: {
      model: CatalogFacetResponse,
      shape: 'array',
    },
    adminCreateCatalogFacet: {
      model: CatalogFacetResponse,
      shape: 'single',
    },
    adminUpdateCatalogFacet: {
      model: CatalogFacetResponse,
      shape: 'single',
    },
    adminDeleteCatalogFacet: { shape: 'none' },
    adminSetProductFacets: { model: ProductDetailResponse, shape: 'single' },
    adminCreateCompositeSlot: {
      model: ProductDetailResponse,
      shape: 'single',
    },
    adminUpdateCompositeSlot: {
      model: ProductDetailResponse,
      shape: 'single',
    },
    adminDeleteCompositeSlot: { shape: 'none' },
    adminCreateCompositeSlotOption: {
      model: ProductDetailResponse,
      shape: 'single',
    },
    adminUpdateCompositeSlotOption: {
      model: ProductDetailResponse,
      shape: 'single',
    },
    adminDeleteCompositeSlotOption: { shape: 'none' },
    adminSetGroupedMembers: {
      model: ProductDetailResponse,
      shape: 'single',
    },
    listAdminDownloadFiles: {
      model: AdminDownloadFileResponse,
      shape: 'array',
    },
    adminUpdateDownloadFile: { shape: 'none' },
    adminDeleteDownloadFile: { shape: 'none' },
    adminPresignMediaUpload: {
      model: PresignedMediaUploadResponse,
      shape: 'single',
    },
    adminRegisterProductMedia: {
      model: ProductMediaResponse,
      shape: 'single',
    },
    adminUpdateProductMedia: {
      model: ProductMediaResponse,
      shape: 'single',
    },
    adminRemoveProductMedia: { shape: 'none' },
    adminRequestProductMediaUpload: {
      model: MediaUploadTicketResponse,
      shape: 'single',
    },
    adminConfirmProductMedia: {
      model: ProductMediaResponse,
      shape: 'single',
    },
    getMediaUrl: { model: MediaUrlResponse, shape: 'single' },

    // Intake / care coordination
    createAppointmentRequest: {
      model: CreateAppointmentRequestResultResponse,
      shape: 'single',
    },
    createIntakeSubmission: {
      model: CreateIntakeSubmissionResultResponse,
      shape: 'single',
    },
    signUpload: { model: SignUploadResultResponse, shape: 'single' },
    getIntakeStatus: { model: IntakeStatusResponse, shape: 'single' },
    listAppointmentRequests: {
      model: AppointmentRequestResponse,
      shape: 'paginated',
    },
    triageAppointmentRequest: {
      model: AppointmentRequestResponse,
      shape: 'single',
    },
    listIntakeSubmissions: {
      model: IntakeSubmissionResponse,
      shape: 'paginated',
    },
    updateIntakeSubmission: {
      model: IntakeSubmissionResponse,
      shape: 'single',
    },
    acceptIntakeSubmission: {
      model: AcceptIntakeResultResponse,
      shape: 'single',
    },
    listHistoryUploads: { model: HistoryUploadResponse, shape: 'paginated' },
    getHistoryUploadUrl: { model: UploadUrlResponse, shape: 'single' },
    updateHistoryUpload: { model: HistoryUploadResponse, shape: 'single' },

    // Client & patient records
    listMyPets: { model: OwnerPetSummaryResponse, shape: 'array' },
    listClients: { model: ClientResponse, shape: 'paginated' },
    createClient: { model: ClientResponse, shape: 'single' },
    getClient: { model: ClientDetailResponse, shape: 'single' },
    updateClient: { model: ClientResponse, shape: 'single' },
    listClientPets: { model: PetResponse, shape: 'array' },
    createPet: { model: PetResponse, shape: 'single' },
    getPet: { model: PetResponse, shape: 'single' },
    updatePet: { model: PetResponse, shape: 'single' },
    listMedicalHistory: {
      model: MedicalHistoryRecordResponse,
      shape: 'array',
    },
    createMedicalHistoryRecord: {
      model: MedicalHistoryRecordUploadResponse,
      shape: 'single',
    },
    listPrimaryVeterinarians: {
      model: PrimaryVeterinarianLinkResponse,
      shape: 'array',
    },
    setPrimaryVeterinarian: {
      model: PrimaryVeterinarianLinkResponse,
      shape: 'single',
    },

    // Pharmacy
    listPrescriptionQueue: {
      model: PrescriptionQueueItemResponse,
      shape: 'paginated',
    },
    getPrescriptionRequest: {
      model: PrescriptionRequestDetailResponse,
      shape: 'single',
    },
    listPrescriptionAudit: {
      model: PrescriptionAuditEntryResponse,
      shape: 'paginated',
    },
    approvePrescription: {
      model: PrescriptionRequestResponse,
      shape: 'single',
    },
    rejectPrescription: {
      model: PrescriptionRequestResponse,
      shape: 'single',
    },
    queryPrescription: {
      model: PrescriptionRequestResponse,
      shape: 'single',
    },
    respondToPrescription: {
      model: PrescriptionOwnerResponseResponse,
      shape: 'single',
    },

    // Messaging
    createWebChatSession: { model: ChatWebSessionResponse, shape: 'single' },
    createMobileChatSession: {
      model: ChatMobileSessionResponse,
      shape: 'single',
    },
    refreshMobileToken: { model: ChatRefreshResponse, shape: 'single' },
    getChatMessages: { model: ChatMessagesResponse, shape: 'single' },
    listAiDocuments: { model: AiDocumentPageResponse, shape: 'page' },
    ingestDocument: { model: AiDocumentSummaryResponse, shape: 'single' },
    getDocument: { model: AiDocumentSummaryResponse, shape: 'single' },
    updateDocument: { model: AiDocumentSummaryResponse, shape: 'single' },
    deleteDocument: { shape: 'none' },
    approveDocument: { model: AiDocumentSummaryResponse, shape: 'single' },
    reindexDocument: { model: AiDocumentSummaryResponse, shape: 'single' },
    archiveDocument: { model: AiDocumentSummaryResponse, shape: 'single' },
    telegramWebhook: { model: TelegramAckResponse, shape: 'single' },

    // Publishing
    listArticles: { model: ArticleSummaryResponse, shape: 'paginated' },
    getArticle: {
      model: ArticleDetailResponse,
      shape: 'single',
      raw: 'redirect',
    },
    listArticleRedirects: {
      model: ArticleSlugRedirectResponse,
      shape: 'array',
    },
    deleteArticle: { shape: 'none' },
    deleteCategory: { shape: 'none' },
    deleteTag: { shape: 'none' },
    listAdminNewsletterSubscribers: {
      model: NewsletterAdminSubscriberResponse,
      metaModel: NewsletterAdminMetaResponse,
      shape: 'paginated',
    },
    exportAdminNewsletterSubscribers: { shape: 'none', raw: 'csv' },
    createArticle: { model: ArticleDetailResponse, shape: 'single' },
    updateArticle: { model: ArticleDetailResponse, shape: 'single' },
    publishArticle: { model: ArticleDetailResponse, shape: 'single' },
    unpublishArticle: { model: ArticleDetailResponse, shape: 'single' },
    archiveArticle: { model: ArticleDetailResponse, shape: 'single' },
    restoreArticle: { model: ArticleDetailResponse, shape: 'single' },
    listAdminArticleImages: {
      model: ArticleImageResponse,
      shape: 'array',
    },
    adminRequestArticleImageUpload: {
      model: MediaUploadTicketResponse,
      shape: 'single',
    },
    adminConfirmArticleImage: {
      model: ArticleImageResponse,
      shape: 'single',
    },
    adminUpdateArticleImage: {
      model: ArticleImageResponse,
      shape: 'single',
    },
    adminRemoveArticleImage: { shape: 'none' },
    listAdminArticles: {
      model: ArticleSummaryResponse,
      shape: 'paginated',
    },
    getAdminArticle: { model: ArticleDetailResponse, shape: 'single' },
    listCategories: { model: CategoryResponse, shape: 'array' },
    createCategory: { model: CategoryResponse, shape: 'single' },
    updateCategory: { model: CategoryResponse, shape: 'single' },
    listTags: { model: TagResponse, shape: 'array' },
    createTag: { model: TagResponse, shape: 'single' },
    updateTag: { model: TagResponse, shape: 'single' },
    subscribeNewsletter: {
      model: NewsletterSubscriptionResponse,
      shape: 'single',
    },
    confirmNewsletter: {
      model: NewsletterSubscriptionResponse,
      shape: 'single',
    },
    confirmNewsletterRedirect: { shape: 'none' },
    unsubscribeNewsletter: {
      model: NewsletterActionResponse,
      shape: 'single',
    },
    unsubscribeNewsletterRedirect: { shape: 'none' },

    // Notifications
    listNotificationDeliveries: {
      model: NotificationDeliveryResponse,
      shape: 'paginated',
    },
    retryNotificationDelivery: {
      model: NotificationDeliveryResponse,
      shape: 'single',
    },

    // Operations
    listAuditLog: { model: AuditLogEntryResponse, shape: 'paginated' },
    listAdminAlerts: { model: AlertResponse, shape: 'paginated' },
    getAdminAlert: { model: AlertResponse, shape: 'single' },
    acknowledgeAdminAlert: { model: AlertResponse, shape: 'single' },
    resolveAdminAlert: { model: AlertResponse, shape: 'single' },
    getAdminDashboard: { model: DashboardResponse, shape: 'single' },
    listInboxConversations: {
      model: InboxConversationResponse,
      shape: 'paginated',
    },
    getInboxConversation: {
      model: InboxConversationDetailResponse,
      shape: 'single',
    },
    listInboxMessages: { model: InboxMessageResponse, shape: 'paginated' },
    sendInboxMessage: { model: InboxMessageResponse, shape: 'single' },
    claimInboxConversation: {
      model: InboxConversationDetailResponse,
      shape: 'single',
    },
    releaseInboxConversation: {
      model: InboxConversationDetailResponse,
      shape: 'single',
    },
    closeInboxConversation: {
      model: InboxConversationDetailResponse,
      shape: 'single',
    },
    addInboxNote: { model: InboxNoteResponse, shape: 'single' },

    // M13 clinic content admin
    listAdminServices: {
      model: AdminServiceResponse,
      shape: 'paginated',
    },
    getAdminService: { model: AdminServiceResponse, shape: 'single' },
    adminCreateService: { model: AdminServiceResponse, shape: 'single' },
    adminUpdateService: { model: AdminServiceResponse, shape: 'single' },
    adminPublishService: { model: AdminServiceResponse, shape: 'single' },
    adminUnpublishService: { model: AdminServiceResponse, shape: 'single' },
    adminArchiveService: { model: AdminServiceResponse, shape: 'single' },
    adminDeleteService: { shape: 'none' },
    listAdminStaffProfiles: {
      model: AdminStaffProfileResponse,
      shape: 'paginated',
    },
    getAdminStaffProfile: {
      model: AdminStaffProfileResponse,
      shape: 'single',
    },
    adminCreateStaffProfile: {
      model: AdminStaffProfileResponse,
      shape: 'single',
    },
    adminUpdateStaffProfile: {
      model: AdminStaffProfileResponse,
      shape: 'single',
    },
    adminPublishStaffProfile: {
      model: AdminStaffProfileResponse,
      shape: 'single',
    },
    adminUnpublishStaffProfile: {
      model: AdminStaffProfileResponse,
      shape: 'single',
    },
    adminArchiveStaffProfile: {
      model: AdminStaffProfileResponse,
      shape: 'single',
    },
    adminDeleteStaffProfile: { shape: 'none' },
    getAdminClinicHours: {
      model: AdminClinicHoursResponse,
      shape: 'single',
    },
    adminReplaceClinicHours: {
      model: AdminClinicHoursResponse,
      shape: 'single',
    },
    listAdminHourExceptions: {
      model: AdminHourExceptionResponse,
      shape: 'array',
    },
    adminCreateHourException: {
      model: AdminHourExceptionResponse,
      shape: 'single',
    },
    adminUpdateHourException: {
      model: AdminHourExceptionResponse,
      shape: 'single',
    },
    adminDeleteHourException: { shape: 'none' },
    getAdminClinicContact: {
      model: AdminClinicContactResponse,
      shape: 'single',
    },
    adminUpdateClinicContact: {
      model: AdminClinicContactResponse,
      shape: 'single',
    },
    listAdminDocuments: {
      model: AdminDocumentResponse,
      shape: 'paginated',
    },
    adminPresignDocumentUpload: {
      model: UploadTicketResponse,
      shape: 'single',
    },
    adminCreateDocument: {
      model: AdminDocumentResponse,
      shape: 'single',
    },
    adminUpdateDocument: {
      model: AdminDocumentResponse,
      shape: 'single',
    },
    adminPublishDocument: {
      model: AdminDocumentResponse,
      shape: 'single',
    },
    adminUnpublishDocument: {
      model: AdminDocumentResponse,
      shape: 'single',
    },
    adminReplaceDocumentFile: {
      model: AdminDocumentResponse,
      shape: 'single',
    },
    listDocumentVersions: {
      model: AdminDocumentVersionResponse,
      shape: 'array',
    },
    adminDeleteDocument: { shape: 'none' },
    adminRequestServiceImageUpload: {
      model: MediaUploadTicketResponse,
      shape: 'single',
    },
    adminConfirmServiceImage: {
      model: AdminServiceResponse,
      shape: 'single',
    },
    adminUpdateServiceImage: {
      model: AdminServiceResponse,
      shape: 'single',
    },
    adminRemoveServiceImage: { shape: 'none' },
    adminRequestStaffPhotoUpload: {
      model: MediaUploadTicketResponse,
      shape: 'single',
    },
    adminConfirmStaffPhoto: {
      model: AdminStaffProfileResponse,
      shape: 'single',
    },
    adminUpdateStaffPhoto: {
      model: AdminStaffProfileResponse,
      shape: 'single',
    },
    adminRemoveStaffPhoto: { shape: 'none' },

    // M13 staff accounts
    listStaffAccounts: {
      model: StaffAccountResponse,
      shape: 'paginated',
    },
    getStaffAccount: { model: StaffAccountResponse, shape: 'single' },
    createStaffAccount: {
      model: StaffInvitationIssuedResponse,
      shape: 'single',
    },
    updateStaffAccount: { model: StaffAccountResponse, shape: 'single' },
    updateStaffAccountRoles: {
      model: StaffAccountResponse,
      shape: 'single',
    },
    resendStaffInvitation: {
      model: StaffInvitationIssuedResponse,
      shape: 'single',
    },
    deactivateStaffAccount: {
      model: StaffAccountResponse,
      shape: 'single',
    },
    reactivateStaffAccount: {
      model: StaffAccountResponse,
      shape: 'single',
    },
    acceptStaffInvitation: { model: AuthTokensResponse, shape: 'single' },
  };
