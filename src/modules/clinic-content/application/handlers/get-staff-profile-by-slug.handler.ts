import { HttpException, HttpStatus } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { GetStaffProfileBySlugQuery } from '../queries/get-staff-profile-by-slug.query';
import { StaffRepository } from '../../infrastructure/repositories/staff.repository';
import { toStaffProfileDto } from '../dto/clinic-content.mapper';
import { StaffProfileDto } from '../dto/clinic-content.dto';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { presentImage } from '../dto/image-presenter';

@QueryHandler(GetStaffProfileBySlugQuery)
export class GetStaffProfileBySlugHandler implements IQueryHandler<GetStaffProfileBySlugQuery> {
  constructor(
    private readonly staff: StaffRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async execute(query: GetStaffProfileBySlugQuery): Promise<StaffProfileDto> {
    const row = await this.staff.findPublishedBySlug(query.slug);
    if (!row) {
      throw new HttpException(
        { code: 'RESOURCE_NOT_FOUND', message: 'Staff profile not found.' },
        HttpStatus.NOT_FOUND,
      );
    }
    return toStaffProfileDto(
      row,
      await presentImage(this.storage, {
        key: row.photoObjectKey,
        widthPx: row.photoWidthPx,
        heightPx: row.photoHeightPx,
        altText: row.photoAltText,
        decorative: row.photoDecorative,
        status: row.photoStatus,
        renditions: row.photoRenditions,
      }),
    );
  }
}
