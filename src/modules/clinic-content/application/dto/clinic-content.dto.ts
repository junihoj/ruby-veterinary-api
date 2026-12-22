/** Clinic Content API response shapes (clinic-content.yaml). */

export interface MediaImageDto {
  url: string;
  widthPx: number | null;
  heightPx: number | null;
  altText: string | null;
  decorative: boolean;
  renditions?: Array<{
    kind: string;
    url: string;
    widthPx: number;
    heightPx: number;
  }>;
}

export interface ClinicHoursDto {
  timezone: string;
  openNow: boolean;
  standard: Array<{
    weekday: number;
    opensAt: string | null;
    closesAt: string | null;
    closed: boolean;
  }>;
  holidays: Array<{
    date: string;
    opensAt: string | null;
    closesAt: string | null;
    closed: boolean;
  }>;
  exceptions: Array<{
    id: string;
    startsOn: string;
    endsOn: string;
    opensAt: string | null;
    closesAt: string | null;
    closed: boolean;
    label: string | null;
  }>;
  effectiveToday: {
    date: string;
    opensAt: string | null;
    closesAt: string | null;
    closed: boolean;
    source: 'standard' | 'exception';
  };
  upcomingExceptions: Array<{
    id: string;
    startsOn: string;
    endsOn: string;
    label: string | null;
  }>;
}

export interface AdminClinicContactDto extends ClinicContactDto {
  timezone: string;
}

export interface ClinicContactDto {
  name: string;
  address: {
    line1: string;
    line2: string | null;
    city: string;
    region: string | null;
    postalCode: string | null;
    country: string;
  };
  mainPhone: string;
  emergencyPhone: string;
  email: string | null;
  whatsappDisplay: string | null;
  mapUrl: string | null;
  socialLinks: {
    facebook?: string;
    instagram?: string;
    x?: string;
    linkedin?: string;
  } | null;
}

export interface ServiceSummaryDto {
  id: string;
  name: string;
  slug: string;
  summary: string;
  baselinePrice: string | null;
  currency: string | null;
  category: string;
  featured: boolean;
  image: MediaImageDto | null;
}

export interface ServiceDetailDto extends ServiceSummaryDto {
  descriptionMd: string | null;
  requiresAppointment: boolean;
}

export interface StaffProfileDto {
  id: string;
  slug: string;
  displayName: string;
  title: string;
  credentials: string[];
  accreditations: string[];
  bioMd: string | null;
  photoUrl: string | null;
  photo: MediaImageDto | null;
  specialisms: string[];
}

export interface DocumentSummaryDto {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  category: string | null;
  mimeType: string;
  byteSize: number;
  updatedAt: string;
}

export interface DocumentDownloadDto {
  downloadUrl: string;
  expiresAt: string;
}

export interface AdminServiceDto {
  id: string;
  name: string;
  slug: string;
  summary: string;
  descriptionMd: string | null;
  baselinePrice: string | null;
  currency: string | null;
  category: string;
  featured: boolean;
  requiresAppointment: boolean;
  published: boolean;
  sortOrder: number;
  image: MediaImageDto | null;
  imageStatus?: string | null;
}

export interface AdminStaffProfileDto {
  id: string;
  userId: string;
  slug: string;
  displayName: string;
  title: string;
  credentials: string[];
  accreditations: string[];
  bioMd: string | null;
  specialisms: string[];
  published: boolean;
  sortOrder: number;
  photo: MediaImageDto | null;
  photoStatus: string | null;
  imageStatus?: string | null;
}

export interface AdminHourExceptionDto {
  id: string;
  startsOn: string;
  endsOn: string;
  opensAt: string | null;
  closesAt: string | null;
  closed: boolean;
  label: string | null;
}

export interface AdminDocumentDto {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  category: string | null;
  mimeType: string;
  byteSize: number;
  published: boolean;
  updatedAt: string;
  versions: Array<{
    id: string;
    version: number;
    mimeType: string;
    byteSize: number;
    createdAt: string;
  }>;
}

export interface DocumentUploadDto {
  objectKey: string;
  uploadUrl: string;
  expiresIn: number;
}
