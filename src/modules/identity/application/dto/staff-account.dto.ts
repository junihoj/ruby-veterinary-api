import { Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

/** Staff account admin DTOs (M13). */

export const STAFF_ROLE_CODES = [
  'receptionist',
  'veterinarian',
  'vet_technician',
  'practice_manager',
] as const;
export type StaffRoleCode = (typeof STAFF_ROLE_CODES)[number];

export class StaffProfileSeedDto {
  @IsString()
  @MaxLength(200)
  displayName: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}

export class CreateStaffAccountDto {
  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsArray()
  @IsIn(STAFF_ROLE_CODES, { each: true })
  roles: StaffRoleCode[];

  @IsOptional()
  @IsString()
  staffProfileId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => StaffProfileSeedDto)
  profile?: StaffProfileSeedDto;
}

export class UpdateStaffAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  staffProfileId?: string | null;
}

export class UpdateStaffRolesDto {
  @IsOptional()
  @IsArray()
  @IsIn(STAFF_ROLE_CODES, { each: true })
  grant?: StaffRoleCode[];

  @IsOptional()
  @IsArray()
  @IsIn(STAFF_ROLE_CODES, { each: true })
  revoke?: StaffRoleCode[];
}

export class AcceptStaffInvitationDto {
  @IsString()
  token: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  password: string;
}

export class DeactivateStaffAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export interface StaffAccountDto {
  id: string;
  email: string;
  displayName: string | null;
  phone: string | null;
  status: string;
  roles: string[];
  lastLoginAt: string | null;
  createdAt: string;
  staffProfileId: string | null;
}

export interface StaffInvitationIssuedDto {
  userId: string;
  email: string;
  expiresAt: string;
  /** Present only in admin responses when explicitly requested. */
  invitationUrl?: string;
}
