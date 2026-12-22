import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import type { StaffProfileRow } from '../../infrastructure/repositories/staff.repository';
import { MediaImageDto, StaffProfileDto } from './clinic-content.dto';

/** Row → DTO for staff profile reads (public and cross-context internal). */
export function toStaffProfileDto(
  row: StaffProfileRow,
  photo: MediaImageDto | null = null,
): StaffProfileDto {
  return {
    id: PrefixedId.format('staffProfile', row.id),
    slug: row.slug,
    displayName: row.displayName,
    title: row.title,
    credentials: row.credentials,
    accreditations: row.accreditations,
    bioMd: row.bioMd,
    photoUrl: photo?.url ?? null,
    photo,
    specialisms: row.specialisms,
  };
}
