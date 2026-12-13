import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { Argon2Hasher } from '../../infrastructure/services/argon2-hasher';
import { StaffAccountRepository } from '../../infrastructure/repositories/staff-account.repository';

export interface StaffBootstrapInput {
  email: string;
  password: string;
  displayName?: string;
}

export interface StaffBootstrapResult {
  created: boolean;
  message: string;
  userId?: string;
}

/**
 * First-manager bootstrap (M13). Reusable from the CLI and tests: it never
 * returns or logs the password and refuses once any active practice_manager
 * exists.
 */
@Injectable()
export class StaffBootstrapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffAccountRepository,
    private readonly hasher: Argon2Hasher,
  ) {}

  async bootstrap(input: StaffBootstrapInput): Promise<StaffBootstrapResult> {
    if (!input.email?.trim() || !input.email.includes('@')) {
      throw badRequest('A valid --email is required.');
    }
    if (!input.password || input.password.length < 10) {
      throw badRequest('--password must be at least 10 characters.');
    }
    if ((await this.staff.countActivePracticeManagers()) > 0) {
      return {
        created: false,
        message:
          'An active practice manager already exists; bootstrap skipped.',
      };
    }
    if (await this.staff.findByEmail(input.email.trim())) {
      throw new HttpException(
        { code: 'EMAIL_TAKEN', message: 'That email is already registered.' },
        HttpStatus.CONFLICT,
      );
    }

    const passwordHash = await this.hasher.hash(input.password);
    const row = await this.staff.createBootstrapManager({
      email: input.email.trim(),
      passwordHash,
      displayName: input.displayName?.trim() || null,
    });
    await this.prisma.auditLog.create({
      data: {
        actorUserId: row.id,
        actorRole: 'practice_manager',
        action: 'identity.staff.bootstrap',
        entityType: 'User',
        entityId: row.id,
        afterJson: { email: row.email, roles: ['practice_manager'] },
      },
    });
    return {
      created: true,
      message: 'Created the first active practice manager.',
      userId: row.id,
    };
  }
}

function badRequest(message: string): HttpException {
  return new HttpException(
    { code: 'VALIDATION_FAILED', message },
    HttpStatus.BAD_REQUEST,
  );
}
