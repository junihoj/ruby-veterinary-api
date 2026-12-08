import { Injectable, OnModuleDestroy } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import type { AppConfig } from '../../../../config/config.types';
import {
  EmailHealth,
  EmailMessage,
  EmailPort,
  EmailSendResult,
} from './email.port';

const HEALTH_CACHE_MS = 60_000;

/**
 * SMTP and JSON transport adapter. SMTP uses a pooled connection; JSON is the
 * deterministic test transport and never touches the network. DKIM is optional
 * and configured as a unit so a partial key cannot silently ship unsigned mail.
 */
@Injectable()
export class NodemailerEmailAdapter implements EmailPort, OnModuleDestroy {
  private readonly transporter: Transporter;
  private readonly smtpEnabled: boolean;
  private healthCache: { expiresAt: number; value: EmailHealth } | undefined;

  constructor(private readonly config: AppConfig) {
    this.smtpEnabled = config.email.transport === 'smtp';
    this.transporter = this.smtpEnabled
      ? nodemailer.createTransport({
          host: config.email.smtp?.host,
          port: config.email.smtp?.port,
          secure: config.email.smtp?.secure ?? false,
          pool: true,
          maxConnections: 5,
          maxMessages: 100,
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 20_000,
          ...(config.email.smtp?.user
            ? {
                auth: {
                  user: config.email.smtp.user,
                  pass: config.email.smtp.pass,
                },
              }
            : {}),
          ...(config.email.dkim
            ? {
                dkim: {
                  domainName: config.email.dkim.domain,
                  keySelector: config.email.dkim.selector,
                  privateKey: config.email.dkim.privateKey.replace(
                    /\\n/g,
                    '\n',
                  ),
                },
              }
            : {}),
        })
      : nodemailer.createTransport({ jsonTransport: true });
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const info = await this.transporter.sendMail({
      from: {
        name: this.config.email.fromName,
        address: this.config.email.fromAddress,
      },
      ...(this.config.email.replyTo
        ? { replyTo: this.config.email.replyTo }
        : {}),
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
      ...(message.headers ? { headers: message.headers } : {}),
    });
    return { messageId: info.messageId };
  }

  async health(): Promise<EmailHealth> {
    if (!this.smtpEnabled) {
      return {
        status: 'disabled',
        configured: true,
        message: 'EMAIL_TRANSPORT=json; mail is captured by Nodemailer.',
      };
    }

    const now = Date.now();
    if (this.healthCache && this.healthCache.expiresAt > now) {
      return this.healthCache.value;
    }

    let value: EmailHealth;
    try {
      await this.transporter.verify();
      value = { status: 'ok', configured: true };
    } catch (error) {
      value = {
        status: 'degraded',
        configured: true,
        message:
          error instanceof Error ? error.message : 'SMTP verification failed.',
      };
    }
    this.healthCache = { expiresAt: now + HEALTH_CACHE_MS, value };
    return value;
  }

  onModuleDestroy(): void {
    this.transporter.close();
  }
}
