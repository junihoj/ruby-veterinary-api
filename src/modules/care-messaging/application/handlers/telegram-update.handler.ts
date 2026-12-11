import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import type {
  HandoffSession,
  ProviderThread,
} from '../../../../generated/prisma/client';
import { HandoffRepository } from '../../infrastructure/repositories/handoff.repository';
import { ProviderThreadRepository } from '../../infrastructure/repositories/provider-thread.repository';
import { WebhookUpdateRepository } from '../../infrastructure/repositories/webhook-update.repository';
import {
  MessagingProviderPort,
  type ProviderThreadRef,
} from '../ports/messaging-provider-port';
import { ClaimHandoffHandler } from './claim-handoff.handler';
import { CloseHandoffHandler } from './close-handoff.handler';
import { AddInboxNoteHandler } from './add-inbox-note.handler';
import { SendStaffMessageHandler } from './send-staff-message.handler';

interface TelegramUser {
  id?: number | string;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramMessage {
  message_id?: number;
  message_thread_id?: number;
  is_topic_message?: boolean;
  text?: string;
  chat?: { id?: number | string; type?: string };
  from?: TelegramUser;
}

interface TelegramUpdate {
  update_id?: number | string;
  message?: TelegramMessage;
}

const OPEN_STATES = new Set(['requested', 'claimed']);
const USAGE =
  'Commands: /claim — assign to yourself; /close — end the handoff; /note <text> — internal note.';

/**
 * Inbound Telegram update handler (api-specification §Telegram Webhook).
 *
 * Command and reply effects go through the same shared inbox handlers as the
 * REST API, so the two surfaces cannot diverge. Updates are deduped before any
 * side effect. Only forum-group topic messages are processed; DMs and the
 * General topic are ignored.
 */
@Injectable()
export class TelegramUpdateHandler {
  private readonly logger = new Logger(TelegramUpdateHandler.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly webhookUpdates: WebhookUpdateRepository,
    private readonly providerThreads: ProviderThreadRepository,
    private readonly handoffs: HandoffRepository,
    private readonly claimHandoff: ClaimHandoffHandler,
    private readonly closeHandoff: CloseHandoffHandler,
    private readonly addNote: AddInboxNoteHandler,
    private readonly sendStaffMessage: SendStaffMessageHandler,
    @Inject(MessagingProviderPort)
    private readonly provider: MessagingProviderPort,
  ) {}

  async execute(raw: unknown): Promise<void> {
    const update = raw as TelegramUpdate;
    if (!update || update.update_id === undefined) return;
    const updateId = String(update.update_id);

    const fresh = await this.webhookUpdates.tryRecord('telegram', updateId);
    if (!fresh) return;

    try {
      await this.dispatch(update);
    } catch (error) {
      // Drop the dedupe row so Telegram's retry is processed, not swallowed.
      await this.webhookUpdates.forget('telegram', updateId).catch(() => {});
      throw error;
    }
  }

  private async dispatch(update: TelegramUpdate): Promise<void> {
    const message = update.message;
    if (!message?.text || message.from?.is_bot) return;
    if (!this.config.telegram) return;
    if (String(message.chat?.id ?? '') !== this.config.telegram.forumGroupId) {
      return;
    }

    const threadId = message.message_thread_id;
    if (threadId === undefined) return;

    const thread = await this.providerThreads.findByProviderThreadId(
      'telegram',
      String(threadId),
    );
    if (!thread) return;

    const handoff = await this.handoffs.findByThreadId(
      'telegram',
      String(threadId),
    );
    const open = handoff && OPEN_STATES.has(handoff.status) ? handoff : null;
    const text = message.text.trim();

    if (text.startsWith('/')) {
      await this.command(text, message, thread, open);
      return;
    }

    if (!open) {
      await this.reply(thread, 'No active handoff is linked to this topic.');
      return;
    }
    await this.bridgeStaffMessage(open, thread, message, text);
  }

  private async command(
    text: string,
    message: TelegramMessage,
    thread: ProviderThread,
    handoff: HandoffSession | null,
  ): Promise<void> {
    const [rawCommand, ...rest] = text.split(/\s+/);
    const command = rawCommand.split('@')[0].toLowerCase();
    const staffName = this.staffName(message.from);

    if (command === '/claim') {
      if (!handoff) {
        await this.reply(thread, 'No active handoff is linked to this topic.');
        return;
      }
      if (handoff.status === 'claimed') {
        await this.reply(thread, this.alreadyClaimed(thread));
        return;
      }

      try {
        await this.claimHandoff.execute({
          conversationId: handoff.conversationId,
          actorUserId: null,
          actorName: staffName,
        });
      } catch (error) {
        if (this.codeOf(error) === 'HANDOFF_ALREADY_CLAIMED') {
          await this.reply(thread, this.alreadyClaimed(thread));
          return;
        }
        throw error;
      }

      await this.reply(
        thread,
        `Claimed by ${staffName}. Messages you send here reach the visitor.`,
      );
      return;
    }

    if (command === '/close') {
      if (!handoff) {
        await this.reply(thread, 'No active handoff is linked to this topic.');
        return;
      }
      const reason = rest.join(' ').trim() || 'staff_closed';
      await this.closeHandoff.execute({
        conversationId: handoff.conversationId,
        reason,
        closeProviderThread: false,
      });
      await this.reply(
        thread,
        'Handoff closed. The visitor has been notified.',
      );
      if (this.provider.isConfigured()) {
        await this.provider.closeThread(this.ref(thread)).catch(() => {});
      }
      return;
    }

    if (command === '/note') {
      const note = rest.join(' ').trim();
      if (!note) {
        await this.reply(thread, 'Usage: /note <text>');
        return;
      }
      if (!handoff) {
        await this.reply(thread, 'No active handoff is linked to this topic.');
        return;
      }
      await this.addNote.execute({
        conversationId: handoff.conversationId,
        bodyText: note,
        actorUserId: null,
      });
      await this.reply(
        thread,
        'Internal note saved (not sent to the visitor).',
      );
      return;
    }

    await this.reply(thread, USAGE);
  }

  private async bridgeStaffMessage(
    handoff: HandoffSession,
    thread: ProviderThread,
    message: TelegramMessage,
    text: string,
  ): Promise<void> {
    const staffName = this.staffName(message.from);
    try {
      await this.sendStaffMessage.execute({
        conversationId: handoff.conversationId,
        bodyText: text,
        actorUserId: null,
        actorName: staffName,
        mirrorToProvider: false,
      });
    } catch (error) {
      if (this.codeOf(error) === 'CHAT_SESSION_EXPIRED') {
        await this.reply(
          thread,
          "The visitor's chat has expired; this reply was not delivered.",
        );
        return;
      }
      throw error;
    }

    // Acknowledge on the Telegram side so staff know the bridge delivered it.
    await this.reply(thread, 'Sent to the visitor.');
  }

  private async reply(thread: ProviderThread, text: string): Promise<void> {
    try {
      await this.provider.sendMessage(this.ref(thread), text);
    } catch (error) {
      this.logger.warn(
        `Telegram reply failed for thread ${thread.providerThreadId}: ${(error as Error).message}`,
      );
    }
  }

  private ref(thread: ProviderThread): ProviderThreadRef {
    return {
      provider: thread.provider,
      threadId: thread.providerThreadId,
      metadata: this.metadata(thread),
    };
  }

  private metadata(thread: ProviderThread): Record<string, unknown> {
    return (thread.metadata as Record<string, unknown> | null) ?? {};
  }

  private alreadyClaimed(thread: ProviderThread): string {
    const value = this.metadata(thread).claimed_by;
    if (value && typeof value === 'object' && 'name' in value) {
      const name = (value as { name?: unknown }).name;
      if (typeof name === 'string' && name.length > 0) {
        return `Already claimed by ${name}.`;
      }
    }
    return 'Another staff member claimed this handoff first.';
  }

  private staffName(from: TelegramUser | undefined): string {
    const full = [from?.first_name, from?.last_name]
      .filter((part): part is string => Boolean(part && part.trim()))
      .join(' ')
      .trim();
    if (full) return full;
    if (from?.username) return `@${from.username}`;
    return 'Clinic staff';
  }

  private codeOf(error: unknown): string | null {
    if (!(error instanceof HttpException)) return null;
    const response = error.getResponse();
    if (typeof response !== 'object' || response === null) return null;
    const code = (response as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
}
