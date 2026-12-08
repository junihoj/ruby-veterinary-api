import { randomUUID } from 'node:crypto';
import {
  EmailHealth,
  EmailMessage,
  EmailPort,
  EmailSendResult,
} from './email.port';

/**
 * Development-only transport. Production boot rejects this adapter through
 * config validation; readiness reports it as disabled rather than pretending
 * mail was provider-delivered.
 */
export class ConsoleEmailAdapter implements EmailPort {
  send(message: EmailMessage): Promise<EmailSendResult> {
    const messageId = `console-${randomUUID()}`;
    process.stdout.write(
      `[email:console] id=${messageId}\n` +
        `To: ${message.to}\n` +
        `Subject: ${message.subject}\n\n` +
        `${message.text}\n` +
        '----------\n',
    );
    return Promise.resolve({ messageId });
  }

  health(): Promise<EmailHealth> {
    return Promise.resolve({
      status: 'disabled',
      configured: true,
      message: 'EMAIL_TRANSPORT=console; mail is written to stdout.',
    });
  }
}
