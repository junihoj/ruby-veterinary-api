import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Clinic Content admin request bodies (M13). */

export class AdminCreateServiceDto {
  @IsString()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsString()
  @MaxLength(1000)
  summary: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  descriptionMd?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'baselinePrice must be a decimal.' })
  baselinePrice?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @IsString()
  @MaxLength(40)
  category: string;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresAppointment?: boolean;

  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class AdminUpdateServiceDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  descriptionMd?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'baselinePrice must be a decimal.' })
  baselinePrice?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresAppointment?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class AdminCreateStaffProfileDto {
  @IsString()
  userId: string;

  @IsString()
  @MaxLength(200)
  displayName: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  credentials?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  accreditations?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  bioMd?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  specialisms?: string[];

  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class AdminUpdateStaffProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  credentials?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  accreditations?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  bioMd?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  specialisms?: string[];

  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class AdminUpdateClinicContactDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressLine1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressLine2?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  mainPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  emergencyPhone?: string;

  @IsOptional()
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  whatsappDisplay?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  mapUrl?: string | null;

  @IsOptional()
  @IsObject()
  socialLinks?: Record<string, string> | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  timezone?: string;
}

export class AdminRequestImageUploadDto {
  @IsString()
  @MaxLength(255)
  fileName: string;

  @IsString()
  @MaxLength(120)
  mimeType: string;

  @IsInt()
  @Min(1)
  byteSize: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  altText?: string;

  @IsOptional()
  @IsBoolean()
  decorative?: boolean;
}

export class AdminUpdateImageDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  altText?: string | null;

  @IsOptional()
  @IsBoolean()
  decorative?: boolean;
}

export class AdminWeeklyHourDto {
  @IsInt()
  @Min(0)
  weekday: number;

  @IsOptional()
  @IsString()
  opensAt?: string;

  @IsOptional()
  @IsString()
  closesAt?: string;

  @IsBoolean()
  closed: boolean;
}

export class AdminReplaceHoursDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdminWeeklyHourDto)
  standard: AdminWeeklyHourDto[];
}

export class AdminCreateHourExceptionDto {
  @IsString()
  startsOn: string;

  @IsString()
  endsOn: string;

  @IsOptional()
  @IsString()
  opensAt?: string;

  @IsOptional()
  @IsString()
  closesAt?: string;

  @IsBoolean()
  closed: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
}

export class AdminUpdateHourExceptionDto {
  @IsOptional()
  @IsString()
  startsOn?: string;

  @IsOptional()
  @IsString()
  endsOn?: string;

  @IsOptional()
  @IsString()
  opensAt?: string | null;

  @IsOptional()
  @IsString()
  closesAt?: string | null;

  @IsOptional()
  @IsBoolean()
  closed?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string | null;
}

export class AdminDocumentPresignDto {
  @IsString()
  @MaxLength(255)
  fileName: string;

  @IsString()
  @MaxLength(120)
  mimeType: string;

  @IsInt()
  @Min(1)
  byteSize: number;
}

export class AdminCreateDocumentDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsBoolean()
  published: boolean;

  @IsString()
  objectKey: string;

  @IsString()
  mimeType: string;

  @IsInt()
  @Min(1)
  byteSize: number;
}

export class AdminUpdateDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string | null;

  @IsOptional()
  @IsBoolean()
  published?: boolean;
}

export class AdminReplaceDocumentDto {
  @IsString()
  objectKey: string;

  @IsString()
  mimeType: string;

  @IsInt()
  @Min(1)
  byteSize: number;
}
