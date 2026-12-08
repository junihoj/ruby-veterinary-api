import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { PrismaService } from '../../../../prisma/prisma.service';
import { ROLE_PERMISSIONS } from '../../../identity/domain/role-permissions';

/**
 * Recipient precedence for staff form alerts:
 *   1. STAFF_ALERT_RECIPIENTS (explicit operational override)
 *   2. active staff whose role grants ops:read
 *   3. legacy FORM_ALERT_EMAIL in development/test only
 *
 * Notifications owns routing, so reading the identity projection here is a
 * deliberate, read-only cross-schema query rather than a Care Coordination
 * dependency. Role codes are derived from the same permission map the auth
 * guard uses so later RBAC changes cannot silently drop staff from alerts.
 */
@Injectable()
export class StaffRecipientRepository {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async resolveStaffAlertRecipients(): Promise<string[]> {
    if (this.config.email.staffAlertRecipients.length > 0) {
      return this.config.email.staffAlertRecipients;
    }

    const opsReadRoles = Object.entries(ROLE_PERMISSIONS)
      .filter(([, permissions]) => permissions.includes('ops:read'))
      .map(([role]) => role);
    if (opsReadRoles.length === 0) return this.fallbackRecipient();

    const rows = await this.prisma.user.findMany({
      where: {
        kind: 'staff',
        status: 'active',
        roles: {
          some: {
            role: {
              code: { in: opsReadRoles },
            },
          },
        },
      },
      select: { email: true },
      orderBy: { email: 'asc' },
    });
    const emails = [...new Set(rows.map((row) => row.email.toLowerCase()))];
    if (emails.length > 0) return emails;

    return this.fallbackRecipient();
  }

  private fallbackRecipient(): string[] {
    if (this.config.nodeEnv !== 'production') {
      return [this.config.formAlertEmail.toLowerCase()];
    }
    return [];
  }
}
