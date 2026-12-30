import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../../../../generated/prisma/client';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { CachePort } from '../../../../shared/cache/cache.port';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { MalwareScannerPort } from '../../../../shared/storage/malware-scanner.port';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import {
  confirmStoredMedia,
  deleteStoredMedia,
  generateMediaKey,
  generateRenditions,
  planRenditions,
} from '../../../../shared/storage/image-inspection';
import { ClinicRepository } from '../../infrastructure/repositories/clinic.repository';
import { DocumentRepository } from '../../infrastructure/repositories/document.repository';
import { HoursRepository } from '../../infrastructure/repositories/hours.repository';
import { ServiceRepository } from '../../infrastructure/repositories/service.repository';
import { StaffRepository } from '../../infrastructure/repositories/staff.repository';
import {
  AdminClinicContactDto,
  AdminDocumentDto,
  AdminHourExceptionDto,
  AdminServiceDto,
  AdminStaffProfileDto,
} from '../dto/clinic-content.dto';
import {
  AdminCreateDocumentDto,
  AdminCreateHourExceptionDto,
  AdminCreateServiceDto,
  AdminCreateStaffProfileDto,
  AdminReplaceDocumentDto,
  AdminRequestImageUploadDto,
  AdminUpdateClinicContactDto,
  AdminUpdateDocumentDto,
  AdminUpdateHourExceptionDto,
  AdminUpdateImageDto,
  AdminUpdateServiceDto,
  AdminUpdateStaffProfileDto,
  AdminWeeklyHourDto,
} from '../dto/clinic-content.requests.dto';
import { presentImage } from '../dto/image-presenter';

export interface UploadTicket {
  id: string;
  objectKey: string;
  uploadUrl: string;
  expiresIn: number;
}

interface StoredRendition {
  kind: string;
  key: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}

@Injectable()
export class ClinicAdminService {
  private readonly logger = new Logger(ClinicAdminService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clinics: ClinicRepository,
    private readonly services: ServiceRepository,
    private readonly staff: StaffRepository,
    private readonly hours: HoursRepository,
    private readonly documents: DocumentRepository,
    private readonly storage: ObjectStoragePort,
    private readonly cache: CachePort,
    @Optional() private readonly scanner?: MalwareScannerPort,
  ) {}

  // -------------------------------------------------------------------------
  // Services
  // -------------------------------------------------------------------------

  async listServices(
    filters: { status?: string; q?: string; category?: string },
    limit: number,
    cursor?: string,
  ): Promise<{
    data: AdminServiceDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const rows = await this.services.listAdmin(
      filters,
      limit,
      cursor ? (PrefixedId.tryAnyToUuid(cursor) ?? undefined) : undefined,
    );
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const data = await Promise.all(page.map((row) => this.toAdminService(row)));
    return {
      data,
      nextCursor: hasMore
        ? PrefixedId.format('service', page[page.length - 1].id)
        : null,
      hasMore,
    };
  }

  async getService(id: string): Promise<AdminServiceDto> {
    const row = await this.serviceOrThrow(id);
    return this.toAdminService(row);
  }

  async createService(input: AdminCreateServiceDto): Promise<AdminServiceDto> {
    const clinic = await this.clinicOrThrow();
    const slug = input.slug ?? slugify(input.name);
    if (await this.services.slugExists(slug)) {
      throw conflict('SERVICE_SLUG_TAKEN', 'A service with that slug exists.');
    }
    const row = await this.services.create({
      clinicId: clinic.id,
      name: input.name,
      slug,
      summary: input.summary,
      descriptionMd: input.descriptionMd ?? null,
      baselinePrice: input.baselinePrice ?? null,
      currency: input.currency ?? null,
      category: input.category,
      featured: input.featured ?? false,
      requiresAppointment: input.requiresAppointment ?? true,
      published: false,
      sortOrder: input.sortOrder ?? 0,
    });
    this.invalidate();
    return this.toAdminService(row);
  }

  async updateService(
    id: string,
    input: AdminUpdateServiceDto,
  ): Promise<AdminServiceDto> {
    const row = await this.serviceOrThrow(id);
    if (input.slug && input.slug !== row.slug) {
      if (await this.services.slugExists(input.slug, row.id)) {
        throw conflict(
          'SERVICE_SLUG_TAKEN',
          'A service with that slug exists.',
        );
      }
    }
    const updated = await this.services.update(row.id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.summary !== undefined ? { summary: input.summary } : {}),
      ...(input.descriptionMd !== undefined
        ? { descriptionMd: input.descriptionMd }
        : {}),
      ...(input.baselinePrice !== undefined
        ? { baselinePrice: input.baselinePrice }
        : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.featured !== undefined ? { featured: input.featured } : {}),
      ...(input.requiresAppointment !== undefined
        ? { requiresAppointment: input.requiresAppointment }
        : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    });
    this.invalidate();
    return this.toAdminService(updated);
  }

  async publishService(id: string): Promise<AdminServiceDto> {
    const row = await this.serviceOrThrow(id);
    assertImageReady(
      row.imageObjectKey,
      row.imageStatus ?? null,
      row.imageAltText ?? null,
      row.imageDecorative ?? false,
    );
    const updated = await this.services.update(row.id, { published: true });
    this.invalidate();
    return this.toAdminService(updated);
  }

  async unpublishService(id: string): Promise<AdminServiceDto> {
    const row = await this.serviceOrThrow(id);
    const updated = await this.services.update(row.id, { published: false });
    this.invalidate();
    return this.toAdminService(updated);
  }

  async archiveService(id: string): Promise<AdminServiceDto> {
    return this.unpublishService(id);
  }

  async deleteService(id: string): Promise<void> {
    const row = await this.serviceOrThrow(id);
    await this.services.softDelete(row.id);
    await deleteStoredMedia(this.storage, [
      row.imageObjectKey,
      ...renditionKeys(row.imageRenditions),
    ]);
    this.invalidate();
  }

  // -------------------------------------------------------------------------
  // Staff profiles
  // -------------------------------------------------------------------------

  async listStaffProfiles(
    filters: { status?: string; q?: string },
    limit: number,
    cursor?: string,
  ): Promise<{
    data: AdminStaffProfileDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const rows = await this.staff.listAdmin(
      filters,
      limit,
      cursor ? (PrefixedId.tryAnyToUuid(cursor) ?? undefined) : undefined,
    );
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const data = await Promise.all(page.map((row) => this.toAdminStaff(row)));
    return {
      data,
      nextCursor: hasMore
        ? PrefixedId.format('staffProfile', page[page.length - 1].id)
        : null,
      hasMore,
    };
  }

  async getStaffProfile(id: string): Promise<AdminStaffProfileDto> {
    const row = await this.staffOrThrow(id);
    return this.toAdminStaff(row);
  }

  async createStaffProfile(
    input: AdminCreateStaffProfileDto,
  ): Promise<AdminStaffProfileDto> {
    const userId = PrefixedId.tryAnyToUuid(input.userId);
    if (!userId) throw notFound('Staff account not found.');
    if (await this.staff.findByUserIdAny(userId)) {
      throw conflict(
        'STAFF_PROFILE_EXISTS',
        'That staff account already has a profile.',
      );
    }
    const deleted = await this.staff.findByUserIdIncludingDeleted(userId);
    if (deleted) {
      if (
        input.slug !== undefined &&
        input.slug !== deleted.slug &&
        (await this.staff.slugExists(input.slug, deleted.id))
      ) {
        throw conflict(
          'STAFF_SLUG_TAKEN',
          'A staff profile with that slug exists.',
        );
      }
      const revived = await this.staff.update(deleted.id, {
        displayName: input.displayName,
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        title: input.title,
        credentials: input.credentials ?? [],
        accreditations: input.accreditations ?? [],
        bioMd: input.bioMd ?? null,
        specialisms: input.specialisms ?? [],
        published: false,
        sortOrder: input.sortOrder ?? 0,
        deletedAt: null,
      });
      this.invalidate();
      return this.toAdminStaff(revived);
    }
    const slug =
      input.slug !== undefined
        ? input.slug
        : await this.uniqueStaffSlug(input.displayName);
    if (input.slug !== undefined && (await this.staff.slugExists(input.slug))) {
      throw conflict(
        'STAFF_SLUG_TAKEN',
        'A staff profile with that slug exists.',
      );
    }
    const row = await this.staff.create({
      userId,
      displayName: input.displayName,
      slug,
      title: input.title,
      credentials: input.credentials ?? [],
      accreditations: input.accreditations ?? [],
      bioMd: input.bioMd ?? null,
      specialisms: input.specialisms ?? [],
      published: false,
      sortOrder: input.sortOrder ?? 0,
    });
    this.invalidate();
    return this.toAdminStaff(row);
  }

  async updateStaffProfile(
    id: string,
    input: AdminUpdateStaffProfileDto,
  ): Promise<AdminStaffProfileDto> {
    const row = await this.staffOrThrow(id);
    if (input.slug !== undefined && input.slug !== row.slug) {
      if (row.published) {
        throw conflict(
          'STAFF_SLUG_LOCKED',
          'Published staff profile slugs cannot be changed.',
        );
      }
      if (await this.staff.slugExists(input.slug, row.id)) {
        throw conflict(
          'STAFF_SLUG_TAKEN',
          'A staff profile with that slug exists.',
        );
      }
    }
    const updated = await this.staff.update(row.id, {
      ...(input.displayName !== undefined
        ? { displayName: input.displayName }
        : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.credentials !== undefined
        ? { credentials: input.credentials }
        : {}),
      ...(input.accreditations !== undefined
        ? { accreditations: input.accreditations }
        : {}),
      ...(input.bioMd !== undefined ? { bioMd: input.bioMd } : {}),
      ...(input.specialisms !== undefined
        ? { specialisms: input.specialisms }
        : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    });
    this.invalidate();
    return this.toAdminStaff(updated);
  }

  async publishStaffProfile(id: string): Promise<AdminStaffProfileDto> {
    const row = await this.staffOrThrow(id);
    assertImageReady(
      row.photoObjectKey,
      row.photoStatus ?? null,
      row.photoAltText ?? null,
      row.photoDecorative ?? false,
    );
    const updated = await this.staff.update(row.id, { published: true });
    this.invalidate();
    return this.toAdminStaff(updated);
  }

  async unpublishStaffProfile(id: string): Promise<AdminStaffProfileDto> {
    const row = await this.staffOrThrow(id);
    const updated = await this.staff.update(row.id, { published: false });
    this.invalidate();
    return this.toAdminStaff(updated);
  }

  async archiveStaffProfile(id: string): Promise<AdminStaffProfileDto> {
    return this.unpublishStaffProfile(id);
  }

  async deleteStaffProfile(id: string): Promise<void> {
    const row = await this.staffOrThrow(id);
    await this.staff.softDelete(row.id);
    await deleteStoredMedia(this.storage, [
      row.photoObjectKey,
      ...renditionKeys(row.photoRenditions),
    ]);
    this.invalidate();
  }

  // -------------------------------------------------------------------------
  // Hours and exceptions
  // -------------------------------------------------------------------------

  async getHours(): Promise<{
    timezone: string;
    standard: Array<{
      weekday: number;
      opensAt: string | null;
      closesAt: string | null;
      closed: boolean;
    }>;
    exceptions: AdminHourExceptionDto[];
  }> {
    const clinic = await this.clinicOrThrow();
    const [standard, exceptions] = await Promise.all([
      this.hours.findStandardHours(),
      this.hours.findExceptions(),
    ]);
    return {
      timezone: clinic.timezone,
      standard: standard.map((row) => ({
        weekday: row.weekday,
        opensAt: row.closed ? null : timeString(row.opensAt),
        closesAt: row.closed ? null : timeString(row.closesAt),
        closed: row.closed,
      })),
      exceptions: exceptions.map(toAdminException),
    };
  }

  async replaceHours(rows: AdminWeeklyHourDto[]): Promise<void> {
    const clinic = await this.clinicOrThrow();
    const weekdays = new Set(rows.map((row) => row.weekday));
    if (
      rows.length !== 7 ||
      weekdays.size !== 7 ||
      [...weekdays].some((day) => day < 0 || day > 6)
    ) {
      throw badRequest('Provide exactly one row for each weekday 0–6.');
    }
    const parsed = rows.map((row) => {
      if (row.closed) {
        return {
          weekday: row.weekday,
          opensAt: midnight(),
          closesAt: midnight(),
          closed: true,
        };
      }
      const opensAt = parseTimeToDate(row.opensAt);
      const closesAt = parseTimeToDate(row.closesAt);
      if (!opensAt || !closesAt) {
        throw badRequest('Open days require opensAt and closesAt (HH:mm).');
      }
      if (opensAt.getTime() >= closesAt.getTime()) {
        throw badRequest('opensAt must be earlier than closesAt.');
      }
      return { weekday: row.weekday, opensAt, closesAt, closed: false };
    });
    await this.hours.replaceStandard(clinic.id, parsed);
    this.invalidate();
  }

  async listExceptions(): Promise<AdminHourExceptionDto[]> {
    return (await this.hours.findExceptions()).map(toAdminException);
  }

  async createException(
    input: AdminCreateHourExceptionDto,
  ): Promise<AdminHourExceptionDto> {
    const clinic = await this.clinicOrThrow();
    const { startsOn, endsOn, opensAt, closesAt } = this.parseException(input);
    if (await this.hours.overlappingException(clinic.id, startsOn, endsOn)) {
      throw overlap();
    }
    const row = await this.hours.createException({
      clinicId: clinic.id,
      startsOn,
      endsOn,
      opensAt,
      closesAt,
      closed: input.closed,
      label: input.label ?? null,
    });
    this.invalidate();
    return toAdminException(row);
  }

  async updateException(
    id: string,
    input: AdminUpdateHourExceptionDto,
  ): Promise<AdminHourExceptionDto> {
    const uuid = PrefixedId.tryAnyToUuid(id);
    const existing = uuid ? await this.hours.findExceptionById(uuid) : null;
    if (!existing) throw notFound('Hour exception not found.');
    const { startsOn, endsOn, opensAt, closesAt } = this.parseException({
      startsOn: input.startsOn ?? dateString(existing.startsOn),
      endsOn: input.endsOn ?? dateString(existing.endsOn),
      closed: input.closed ?? existing.closed,
      ...(input.opensAt !== undefined
        ? { opensAt: input.opensAt ?? undefined }
        : existing.opensAt
          ? { opensAt: timeString(existing.opensAt) }
          : {}),
      ...(input.closesAt !== undefined
        ? { closesAt: input.closesAt ?? undefined }
        : existing.closesAt
          ? { closesAt: timeString(existing.closesAt) }
          : {}),
    });
    if (
      await this.hours.overlappingException(
        existing.clinicId,
        startsOn,
        endsOn,
        existing.id,
      )
    ) {
      throw overlap();
    }
    const row = await this.hours.updateException(existing.id, {
      startsOn,
      endsOn,
      opensAt,
      closesAt,
      closed: input.closed ?? existing.closed,
      label: input.label !== undefined ? input.label : existing.label,
    });
    this.invalidate();
    return toAdminException(row);
  }

  async deleteException(id: string): Promise<void> {
    const uuid = PrefixedId.tryAnyToUuid(id);
    const existing = uuid ? await this.hours.findExceptionById(uuid) : null;
    if (!existing) throw notFound('Hour exception not found.');
    await this.hours.deleteException(existing.id);
    this.invalidate();
  }

  // -------------------------------------------------------------------------
  // Contact
  // -------------------------------------------------------------------------

  async getContact(): Promise<AdminClinicContactDto> {
    const clinic = await this.clinicOrThrow();
    return {
      name: clinic.name,
      address: {
        line1: clinic.addressLine1,
        line2: clinic.addressLine2,
        city: clinic.city,
        region: clinic.region,
        postalCode: clinic.postalCode,
        country: clinic.country,
      },
      mainPhone: clinic.mainPhone,
      emergencyPhone: clinic.emergencyPhone,
      email: clinic.email ?? null,
      whatsappDisplay: clinic.whatsappDisplay,
      mapUrl: clinic.mapUrl ?? null,
      socialLinks: parseSocialLinks(clinic.socialLinksJson),
      timezone: clinic.timezone,
    };
  }

  async updateContact(
    input: AdminUpdateClinicContactDto,
  ): Promise<AdminClinicContactDto> {
    const clinic = await this.clinicOrThrow();
    await this.clinics.updateClinic(clinic.id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.addressLine1 !== undefined
        ? { addressLine1: input.addressLine1 }
        : {}),
      ...(input.addressLine2 !== undefined
        ? { addressLine2: input.addressLine2 }
        : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.region !== undefined ? { region: input.region } : {}),
      ...(input.postalCode !== undefined
        ? { postalCode: input.postalCode }
        : {}),
      ...(input.country !== undefined ? { country: input.country } : {}),
      ...(input.mainPhone !== undefined ? { mainPhone: input.mainPhone } : {}),
      ...(input.emergencyPhone !== undefined
        ? { emergencyPhone: input.emergencyPhone }
        : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.whatsappDisplay !== undefined
        ? { whatsappDisplay: input.whatsappDisplay }
        : {}),
      ...(input.mapUrl !== undefined ? { mapUrl: input.mapUrl } : {}),
      ...(input.socialLinks !== undefined
        ? { socialLinksJson: input.socialLinks }
        : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
    });
    this.invalidate();
    return this.getContact();
  }

  // -------------------------------------------------------------------------
  // Documents
  // -------------------------------------------------------------------------

  async listDocuments(
    limit: number,
    cursor?: string,
  ): Promise<{
    data: AdminDocumentDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const rows = await this.documents.listAdmin(
      limit,
      cursor ? (PrefixedId.tryAnyToUuid(cursor) ?? undefined) : undefined,
    );
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const data = page.map((row) => toAdminDocument(row, []));
    return {
      data,
      nextCursor: hasMore
        ? PrefixedId.format('document', page[page.length - 1].id)
        : null,
      hasMore,
    };
  }

  async presignDocument(input: {
    fileName: string;
    mimeType: string;
    byteSize: number;
  }): Promise<{ objectKey: string; uploadUrl: string; expiresIn: number }> {
    if (input.mimeType !== 'application/pdf') {
      throw unprocessable(
        'MEDIA_TYPE_NOT_ALLOWED',
        'Only PDF documents are supported.',
      );
    }
    if (input.byteSize > this.config.media.maxBytes) {
      throw unprocessable('MEDIA_TOO_LARGE', 'That document is too large.');
    }
    const safeName = input.fileName
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .slice(-80);
    const objectKey = `documents/${randomUUID()}-${safeName}`;
    const { url, expiresIn } = await this.storage.presignUpload(
      objectKey,
      input.mimeType,
    );
    return { objectKey, uploadUrl: url, expiresIn };
  }

  async createDocument(
    input: AdminCreateDocumentDto,
  ): Promise<AdminDocumentDto> {
    const slug = input.slug ?? slugify(input.title);
    if (await this.documents.slugExists(slug)) {
      throw conflict(
        'DOCUMENT_SLUG_TAKEN',
        'A document with that slug exists.',
      );
    }
    const row = await this.documents.create({
      title: input.title,
      slug,
      description: input.description ?? null,
      category: input.category ?? null,
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      published: false,
    });
    this.invalidate();
    return toAdminDocument(row, []);
  }

  async updateDocument(
    id: string,
    input: AdminUpdateDocumentDto,
  ): Promise<AdminDocumentDto> {
    const row = await this.documentOrThrow(id);
    const updated = await this.documents.update(row.id, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
    });
    this.invalidate();
    return toAdminDocument(updated, []);
  }

  async publishDocument(id: string): Promise<AdminDocumentDto> {
    const row = await this.documentOrThrow(id);
    if (row.published) return this.getDocument(row.id);
    await this.documents.update(row.id, { published: true });
    this.invalidate();
    return this.getDocument(row.id);
  }

  async unpublishDocument(id: string): Promise<AdminDocumentDto> {
    const row = await this.documentOrThrow(id);
    if (!row.published) return this.getDocument(row.id);
    await this.documents.update(row.id, { published: false });
    this.invalidate();
    return this.getDocument(row.id);
  }

  async replaceDocument(
    id: string,
    input: AdminReplaceDocumentDto,
    actorUserId: string,
  ): Promise<AdminDocumentDto> {
    const row = await this.documentOrThrow(id);
    const updated = await this.documents.replaceFile(row.id, {
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      createdBy: actorUserId,
    });
    this.invalidate();
    return this.getDocument(updated.id);
  }

  async getDocument(id: string): Promise<AdminDocumentDto> {
    const row = await this.documents.findAdminById(id);
    if (!row) throw notFound('Document not found.');
    return toAdminDocument(
      row,
      (row.versions ?? []).map((version) => ({
        id: PrefixedId.format('document', version.id),
        version: version.version,
        mimeType: version.mimeType,
        byteSize: version.byteSize,
        createdAt: version.createdAt.toISOString(),
      })),
    );
  }

  async deleteDocument(id: string): Promise<void> {
    const row = await this.documentOrThrow(id);
    await this.documents.softDelete(row.id);
    this.invalidate();
  }

  // -------------------------------------------------------------------------
  // Service image media
  // -------------------------------------------------------------------------

  async requestServiceImage(
    id: string,
    input: AdminRequestImageUploadDto,
  ): Promise<UploadTicket> {
    const row = await this.serviceOrThrow(id);
    this.assertImageInput(input);
    const keyPrefix = `content/services/${row.id}`;
    const objectKey = generateMediaKey(keyPrefix);
    const { url, expiresIn } = await this.storage.presignUpload(
      objectKey,
      input.mimeType,
    );
    await this.services.update(row.id, {
      imageObjectKey: objectKey,
      imageMimeType: input.mimeType,
      imageByteSize: input.byteSize,
      imageAltText: input.altText?.trim() || null,
      imageDecorative: input.decorative ?? false,
      imageStatus: 'pending',
      imageUpdatedAt: new Date(),
    });
    this.invalidate();
    return {
      id: PrefixedId.format('service', row.id),
      objectKey,
      uploadUrl: url,
      expiresIn,
    };
  }

  async confirmServiceImage(id: string): Promise<AdminServiceDto> {
    const row = await this.serviceOrThrow(id);
    if (!row.imageObjectKey) throw badRequest('Request an upload first.');
    const media = await this.confirmImage(row.imageObjectKey);
    const renditions = await this.writeRenditions(
      media.key,
      row.imageObjectKey,
    );
    const updated = await this.services.update(row.id, {
      imageMimeType: media.mimeType,
      imageByteSize: media.sizeBytes,
      imageWidthPx: media.width,
      imageHeightPx: media.height,
      imageChecksum: media.checksum,
      imageStatus: 'ready',
      imageRenditions: renditions as unknown as Prisma.InputJsonValue,
      imageUpdatedAt: new Date(),
    });
    this.invalidate();
    return this.toAdminService(updated);
  }

  async updateServiceImage(
    id: string,
    input: AdminUpdateImageDto,
  ): Promise<AdminServiceDto> {
    const row = await this.serviceOrThrow(id);
    if (input.decorative === false && input.altText === null) {
      throw unprocessable(
        'MEDIA_ALT_TEXT_REQUIRED',
        'Provide alt text or mark the image decorative.',
      );
    }
    const updated = await this.services.update(row.id, {
      ...(input.altText !== undefined ? { imageAltText: input.altText } : {}),
      ...(input.decorative !== undefined
        ? { imageDecorative: input.decorative }
        : {}),
    });
    this.invalidate();
    return this.toAdminService(updated);
  }

  async removeServiceImage(id: string): Promise<void> {
    const row = await this.serviceOrThrow(id);
    await deleteStoredMedia(this.storage, [
      row.imageObjectKey,
      ...renditionKeys(row.imageRenditions),
    ]);
    await this.services.update(row.id, {
      imageObjectKey: null,
      imageMimeType: null,
      imageByteSize: null,
      imageWidthPx: null,
      imageHeightPx: null,
      imageChecksum: null,
      imageAltText: null,
      imageDecorative: false,
      imageStatus: null,
      imageRenditions: Prisma.DbNull,
      imageUpdatedAt: null,
    });
    this.invalidate();
  }

  // -------------------------------------------------------------------------
  // Staff photo media
  // -------------------------------------------------------------------------

  async requestStaffPhoto(
    id: string,
    input: AdminRequestImageUploadDto,
  ): Promise<UploadTicket> {
    const row = await this.staffOrThrow(id);
    this.assertImageInput(input);
    const objectKey = generateMediaKey(`content/staff/${row.id}`);
    const { url, expiresIn } = await this.storage.presignUpload(
      objectKey,
      input.mimeType,
    );
    await this.staff.update(row.id, {
      photoObjectKey: objectKey,
      photoMimeType: input.mimeType,
      photoByteSize: input.byteSize,
      photoAltText: input.altText?.trim() || null,
      photoDecorative: input.decorative ?? false,
      photoStatus: 'pending',
      photoUpdatedAt: new Date(),
    });
    this.invalidate();
    return {
      id: PrefixedId.format('staffProfile', row.id),
      objectKey,
      uploadUrl: url,
      expiresIn,
    };
  }

  async confirmStaffPhoto(id: string): Promise<AdminStaffProfileDto> {
    const row = await this.staffOrThrow(id);
    if (!row.photoObjectKey) throw badRequest('Request an upload first.');
    const media = await this.confirmImage(row.photoObjectKey);
    const renditions = await this.writeRenditions(
      media.key,
      row.photoObjectKey,
    );
    const updated = await this.staff.update(row.id, {
      photoMimeType: media.mimeType,
      photoByteSize: media.sizeBytes,
      photoWidthPx: media.width,
      photoHeightPx: media.height,
      photoChecksum: media.checksum,
      photoStatus: 'ready',
      photoRenditions: renditions as unknown as Prisma.InputJsonValue,
      photoUpdatedAt: new Date(),
    });
    this.invalidate();
    return this.toAdminStaff(updated);
  }

  async updateStaffPhoto(
    id: string,
    input: AdminUpdateImageDto,
  ): Promise<AdminStaffProfileDto> {
    const row = await this.staffOrThrow(id);
    const updated = await this.staff.update(row.id, {
      ...(input.altText !== undefined ? { photoAltText: input.altText } : {}),
      ...(input.decorative !== undefined
        ? { photoDecorative: input.decorative }
        : {}),
    });
    this.invalidate();
    return this.toAdminStaff(updated);
  }

  async removeStaffPhoto(id: string): Promise<void> {
    const row = await this.staffOrThrow(id);
    await deleteStoredMedia(this.storage, [
      row.photoObjectKey,
      ...renditionKeys(row.photoRenditions),
    ]);
    await this.staff.update(row.id, {
      photoObjectKey: null,
      photoMimeType: null,
      photoByteSize: null,
      photoWidthPx: null,
      photoHeightPx: null,
      photoChecksum: null,
      photoAltText: null,
      photoDecorative: false,
      photoStatus: null,
      photoRenditions: Prisma.DbNull,
      photoUpdatedAt: null,
    });
    this.invalidate();
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private async confirmImage(objectKey: string): Promise<{
    key: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
    checksum: string;
  }> {
    return confirmStoredMedia(
      this.storage,
      objectKey,
      {
        maxBytes: this.config.media.maxBytes,
        maxPixels: 40_000_000,
        allowedMimeTypes: this.config.media.mimeTypes,
      },
      this.scanner,
    );
  }

  private async writeRenditions(
    key: string,
    objectKey: string,
  ): Promise<StoredRendition[]> {
    try {
      const buffer = await this.storage.getObject(key);
      const base = objectKey.replace(/\/original$/, '');
      const specs = planRenditions(this.config.media, base);
      if (specs.length === 0) return [];
      const generated = await generateRenditions(buffer, specs);
      const stored: StoredRendition[] = [];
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
        `Rendition generation failed for ${key}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return [];
    }
  }

  private assertImageInput(input: AdminRequestImageUploadDto): void {
    if (!this.config.media.mimeTypes.includes(input.mimeType)) {
      throw unprocessable(
        'MEDIA_TYPE_NOT_ALLOWED',
        'That image type is not allowed.',
      );
    }
    if (input.byteSize > this.config.media.maxBytes) {
      throw unprocessable('MEDIA_TOO_LARGE', 'That image is too large.');
    }
  }

  private async toAdminService(row: {
    id: string;
    name: string;
    slug: string;
    summary: string;
    descriptionMd: string | null;
    baselinePrice: { toString(): string } | null;
    currency: string | null;
    category: string;
    featured: boolean;
    requiresAppointment: boolean;
    published: boolean;
    sortOrder: number;
    imageObjectKey?: string | null;
    imageWidthPx?: number | null;
    imageHeightPx?: number | null;
    imageAltText?: string | null;
    imageDecorative?: boolean | null;
    imageStatus?: string | null;
    imageRenditions?: unknown;
  }): Promise<AdminServiceDto> {
    return {
      id: PrefixedId.format('service', row.id),
      name: row.name,
      slug: row.slug,
      summary: row.summary,
      descriptionMd: row.descriptionMd,
      baselinePrice: row.baselinePrice ? String(row.baselinePrice) : null,
      currency: row.currency,
      category: row.category,
      featured: row.featured,
      requiresAppointment: row.requiresAppointment,
      published: row.published,
      sortOrder: row.sortOrder,
      image: await presentImage(this.storage, {
        key: row.imageObjectKey,
        widthPx: row.imageWidthPx,
        heightPx: row.imageHeightPx,
        altText: row.imageAltText,
        decorative: row.imageDecorative,
        status: row.imageStatus,
        renditions: row.imageRenditions,
      }),
      imageStatus: row.imageStatus ?? null,
    };
  }

  private async uniqueStaffSlug(displayName: string): Promise<string> {
    const base = (slugify(displayName) || 'staff').slice(0, 110);
    let candidate = base;
    let suffix = 2;
    while (await this.staff.slugExists(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  private async toAdminStaff(row: {
    id: string;
    userId: string;
    displayName: string;
    slug: string;
    title: string;
    credentials: string[];
    accreditations: string[];
    bioMd: string | null;
    specialisms: string[];
    published: boolean;
    sortOrder: number;
    photoObjectKey?: string | null;
    photoWidthPx?: number | null;
    photoHeightPx?: number | null;
    photoAltText?: string | null;
    photoDecorative?: boolean | null;
    photoStatus?: string | null;
    photoRenditions?: unknown;
  }): Promise<AdminStaffProfileDto> {
    return {
      id: PrefixedId.format('staffProfile', row.id),
      userId: PrefixedId.format('user', row.userId),
      slug: row.slug,
      displayName: row.displayName,
      title: row.title,
      credentials: row.credentials,
      accreditations: row.accreditations,
      bioMd: row.bioMd,
      specialisms: row.specialisms,
      published: row.published,
      sortOrder: row.sortOrder,
      photo: await presentImage(this.storage, {
        key: row.photoObjectKey,
        widthPx: row.photoWidthPx,
        heightPx: row.photoHeightPx,
        altText: row.photoAltText,
        decorative: row.photoDecorative,
        status: row.photoStatus,
        renditions: row.photoRenditions,
      }),
      photoStatus: row.photoStatus ?? null,
    };
  }

  private parseException(input: {
    startsOn: string;
    endsOn: string;
    opensAt?: string | null;
    closesAt?: string | null;
    closed: boolean;
  }): {
    startsOn: Date;
    endsOn: Date;
    opensAt: Date | null;
    closesAt: Date | null;
  } {
    const startsOn = parseDate(input.startsOn);
    const endsOn = parseDate(input.endsOn);
    if (!startsOn || !endsOn) {
      throw badRequest('startsOn and endsOn must be ISO dates (YYYY-MM-DD).');
    }
    if (startsOn.getTime() > endsOn.getTime()) {
      throw badRequest('endsOn must not be before startsOn.');
    }
    if (input.closed) {
      return { startsOn, endsOn, opensAt: null, closesAt: null };
    }
    const opensAt = parseTimeToDate(input.opensAt);
    const closesAt = parseTimeToDate(input.closesAt);
    if (!opensAt || !closesAt) {
      throw badRequest('Open exceptions require opensAt and closesAt (HH:mm).');
    }
    if (opensAt.getTime() >= closesAt.getTime()) {
      throw badRequest('opensAt must be earlier than closesAt.');
    }
    return { startsOn, endsOn, opensAt, closesAt };
  }

  private async clinicOrThrow() {
    const clinic = await this.clinics.findClinic();
    if (!clinic) throw notFound('Clinic not found.');
    return clinic;
  }

  private async serviceOrThrow(id: string) {
    const uuid = PrefixedId.tryAnyToUuid(id);
    const row = uuid ? await this.services.findAdminById(uuid) : null;
    if (!row) throw notFound('Service not found.');
    return row;
  }

  private async staffOrThrow(id: string) {
    const uuid = PrefixedId.tryAnyToUuid(id);
    const row = uuid ? await this.staff.findAdminById(uuid) : null;
    if (!row) throw notFound('Staff profile not found.');
    return row;
  }

  private async documentOrThrow(id: string) {
    const uuid = PrefixedId.tryAnyToUuid(id);
    const row = uuid ? await this.documents.findAdminById(uuid) : null;
    if (!row) throw notFound('Document not found.');
    return row;
  }

  private invalidate(): void {
    this.cache.deleteByPrefix('content:');
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '');
}

function midnight(): Date {
  return new Date(Date.UTC(1970, 0, 1, 0, 0, 0));
}

function parseTimeToDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return new Date(Date.UTC(1970, 0, 1, hours, minutes, seconds));
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function timeString(date: Date | null | undefined): string | null {
  return date ? date.toISOString().slice(11, 19) : null;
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

function parseSocialLinks(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'string' && entry.trim().length > 0) {
      result[key] = entry.trim();
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

function toAdminException(row: {
  id: string;
  startsOn: Date;
  endsOn: Date;
  opensAt: Date | null;
  closesAt: Date | null;
  closed: boolean;
  label: string | null;
}): AdminHourExceptionDto {
  return {
    id: PrefixedId.format('hourException', row.id),
    startsOn: dateString(row.startsOn),
    endsOn: dateString(row.endsOn),
    opensAt: row.closed ? null : timeString(row.opensAt),
    closesAt: row.closed ? null : timeString(row.closesAt),
    closed: row.closed,
    label: row.label,
  };
}

function toAdminDocument(
  row: {
    id: string;
    title: string;
    slug: string;
    description: string | null;
    category?: string | null;
    mimeType: string;
    byteSize: number;
    published: boolean;
    updatedAt?: Date;
  },
  versions: AdminDocumentDto['versions'],
): AdminDocumentDto {
  return {
    id: PrefixedId.format('document', row.id),
    title: row.title,
    slug: row.slug,
    description: row.description,
    category: row.category ?? null,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    published: row.published,
    updatedAt: (row.updatedAt ?? new Date()).toISOString(),
    versions,
  };
}

export function assertImageReady(
  key: string | null | undefined,
  status: string | null,
  altText: string | null,
  decorative: boolean,
): void {
  if (!key) return;
  if (status !== 'ready') {
    throw unprocessable(
      'MEDIA_NOT_READY',
      'Confirm the image upload before publishing.',
    );
  }
  if (!decorative && !altText?.trim()) {
    throw unprocessable(
      'MEDIA_ALT_TEXT_REQUIRED',
      'Add alt text or mark the image decorative before publishing.',
    );
  }
}

export function notFound(message: string): HttpException {
  return new HttpException(
    { code: 'RESOURCE_NOT_FOUND', message },
    HttpStatus.NOT_FOUND,
  );
}

export function badRequest(message: string): HttpException {
  return new HttpException(
    { code: 'VALIDATION_FAILED', message },
    HttpStatus.BAD_REQUEST,
  );
}

export function unprocessable(code: string, message: string): HttpException {
  return new HttpException({ code, message }, HttpStatus.UNPROCESSABLE_ENTITY);
}

export function conflict(code: string, message: string): HttpException {
  return new HttpException({ code, message }, HttpStatus.CONFLICT);
}

function overlap(): HttpException {
  return unprocessable(
    'HOUR_EXCEPTION_OVERLAP',
    'That date range overlaps an existing exception.',
  );
}
