import { QueryHandler, IQueryHandler } from '@nestjs/cqrs';
import { HttpException, HttpStatus } from '@nestjs/common';
import { GetClinicContactQuery } from '../queries/get-clinic-contact.query';
import { ClinicRepository } from '../../infrastructure/repositories/clinic.repository';
import { ClinicContactDto } from '../dto/clinic-content.dto';

interface SocialLinks {
  facebook?: string;
  instagram?: string;
  x?: string;
  linkedin?: string;
}

function parseSocialLinks(value: unknown): SocialLinks | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const links: SocialLinks = {};
  for (const key of ['facebook', 'instagram', 'x', 'linkedin'] as const) {
    const entry = source[key];
    if (typeof entry === 'string' && entry.trim().length > 0) {
      links[key] = entry.trim();
    }
  }
  return Object.keys(links).length > 0 ? links : null;
}

@QueryHandler(GetClinicContactQuery)
export class GetClinicContactHandler implements IQueryHandler<GetClinicContactQuery> {
  constructor(private readonly clinics: ClinicRepository) {}

  async execute(query: GetClinicContactQuery): Promise<ClinicContactDto> {
    void query;
    const clinic = await this.clinics.findClinic();
    if (!clinic) {
      throw new HttpException(
        { code: 'RESOURCE_NOT_FOUND', message: 'Clinic not found.' },
        HttpStatus.NOT_FOUND,
      );
    }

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
    };
  }
}
