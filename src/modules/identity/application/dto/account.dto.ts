import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

/** M14 auth lifecycle request DTOs (auth.yaml). */

export class ForgotPasswordRequestDto {
  @IsEmail()
  email: string;
}

export class ResetPasswordRequestDto {
  @IsString()
  @MaxLength(4096)
  token: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  newPassword: string;
}

export class VerifyEmailRequestDto {
  @IsString()
  @MaxLength(4096)
  token: string;
}
