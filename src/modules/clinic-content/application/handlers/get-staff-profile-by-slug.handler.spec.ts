import { GetStaffProfileBySlugHandler } from './get-staff-profile-by-slug.handler';
import { GetStaffProfileBySlugQuery } from '../queries/get-staff-profile-by-slug.query';
import type { StaffRepository } from '../../infrastructure/repositories/staff.repository';
import type { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';

const UUID = '00000000-0000-4000-8000-000000000001';

const row = {
  id: UUID,
  userId: UUID,
  displayName: 'Dr. Ada Lovelace',
  slug: 'dr-ada-lovelace',
  title: 'Veterinarian',
  credentials: ['BVetMed'],
  accreditations: ['RCVS'],
  bioMd: null,
  photoObjectKey: null,
  specialisms: ['feline'],
  published: true,
  sortOrder: 0,
};

describe('GetStaffProfileBySlugHandler', () => {
  it('returns the published profile with its slug and prefixed id', async () => {
    const findPublishedBySlug = jest.fn().mockResolvedValue(row);
    const handler = new GetStaffProfileBySlugHandler(
      { findPublishedBySlug } as unknown as StaffRepository,
      {} as ObjectStoragePort,
    );

    const result = await handler.execute(
      new GetStaffProfileBySlugQuery('dr-ada-lovelace'),
    );

    expect(findPublishedBySlug).toHaveBeenCalledWith('dr-ada-lovelace');
    expect(result).toMatchObject({
      id: `stf_${UUID}`,
      slug: 'dr-ada-lovelace',
      displayName: 'Dr. Ada Lovelace',
      photoUrl: null,
    });
  });

  it('throws 404 RESOURCE_NOT_FOUND for unknown or unpublished slugs', async () => {
    const handler = new GetStaffProfileBySlugHandler(
      {
        findPublishedBySlug: jest.fn().mockResolvedValue(null),
      } as unknown as StaffRepository,
      {} as ObjectStoragePort,
    );

    await expect(
      handler.execute(new GetStaffProfileBySlugQuery('missing')),
    ).rejects.toMatchObject({
      status: 404,
      response: { code: 'RESOURCE_NOT_FOUND' },
    });
  });
});
