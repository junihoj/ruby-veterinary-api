import { Injectable } from '@nestjs/common';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import type { IntegrationEvent } from '../../../../shared/integration/integration-event';
import { IdentityFacadePort } from '../../../identity/application/facades/identity-facade-port';
import { ClientRecordsFacadePort } from '../../../client-patient-records/application/facades/client-records-facade-port';
import { GetPetQuery } from '../../../client-patient-records/application/queries/get-pet.query';
import type { TemplateContext, TemplateId } from '../../templates/contexts';
import { NotificationsService } from './notifications.service';

export interface EmailRecipient {
  id: string;
  email: string;
  name: string;
}

@Injectable()
export class NotificationEventService {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly identity: IdentityFacadePort,
    private readonly clientRecords: ClientRecordsFacadePort,
  ) {}

  async user(
    userId: string | null | undefined,
  ): Promise<EmailRecipient | null> {
    if (!userId) return null;
    const uuid = PrefixedId.tryAnyToUuid(userId);
    if (!uuid) return null;
    const user = await this.identity.getUserById(uuid);
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      name: user.displayName?.trim() || user.email.split('@')[0] || 'there',
    };
  }

  async petName(petId: string | null | undefined): Promise<string | null> {
    if (!petId) return null;
    try {
      const pet = await this.clientRecords.getPet(new GetPetQuery(petId));
      return pet.name;
    } catch {
      return null;
    }
  }

  async send(
    event: IntegrationEvent<unknown>,
    templateId: TemplateId,
    recipient: EmailRecipient,
    context: TemplateContext,
  ): Promise<void> {
    await this.notifications.send({
      templateId,
      to: recipient.email,
      context: {
        ...context,
        recipientName: context.recipientName || recipient.name,
      },
      eventId: event.eventId,
    });
  }
}
