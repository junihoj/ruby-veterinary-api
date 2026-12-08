import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Handlebars from 'handlebars';
import juice from 'juice';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import {
  TEMPLATE_IDS,
  TemplateRenderError,
  validateTemplateContext,
  type TemplateContext,
  type TemplateId,
} from '../../templates/contexts';
import {
  templateDefinition,
  type TemplateDefinition,
} from '../../templates/registry';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

interface CompiledTemplate {
  subject: Handlebars.TemplateDelegate;
  html: Handlebars.TemplateDelegate;
  text: Handlebars.TemplateDelegate;
}

/** Email headers must never contain CR/LF (header injection). */
function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/** Convert a Handlebars value without ever relying on Object's default form. */
function displayValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return `${value}`;
  }
  if (value instanceof Date) return value.toISOString();
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}

/**
 * Compiles the notification templates once at boot. The template source is
 * copied into dist by nest-cli; tests and the preview script load the same
 * source tree.
 */
@Injectable()
export class TemplateRenderer implements OnModuleInit {
  private readonly handlebars = Handlebars.create();
  private readonly compiled = new Map<TemplateId, CompiledTemplate>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.registerHelpers();
  }

  onModuleInit(): void {
    this.load();
  }

  list(): readonly TemplateId[] {
    return TEMPLATE_IDS;
  }

  definition(id: TemplateId): TemplateDefinition {
    return templateDefinition(id);
  }

  /**
   * Compiles an inline source with the same strict/escaping settings and
   * helpers. Used by the preview script and renderer boundary tests.
   */
  renderInline(source: string, data: Record<string, unknown>): string {
    return this.compileSource(source)(data);
  }

  render(id: TemplateId, context: TemplateContext): RenderedEmail {
    const compiled = this.compiled.get(id);
    if (!compiled) {
      throw new TemplateRenderError(`Template ${id} is not compiled.`);
    }
    validateTemplateContext(id, context);
    if (context.actionUrl && !context.actionLabel) {
      throw new TemplateRenderError(
        `Template ${id} requires actionLabel when actionUrl is set.`,
      );
    }

    const data = {
      ...context,
      // Strict Handlebars throws on an absent property even inside `#if`.
      // Optional context keys are therefore always materialized as null.
      reference: context.reference ?? null,
      actionUrl: context.actionUrl ?? null,
      actionLabel: context.actionLabel ?? null,
      note: context.note ?? null,
      unsubscribeUrl: context.unsubscribeUrl ?? null,
      clinic: this.config.clinic,
    };
    const subject = sanitizeHeader(compiled.subject(data));
    const text = compiled.text(data).trim();
    const renderedHtml = compiled.html(data);
    const html = juice(renderedHtml, {
      applyStyleTags: true,
      removeStyleTags: true,
      preserveMediaQueries: true,
      insertPreservedExtraCss: false,
    });

    const headers: Record<string, string> = {};
    const definition = templateDefinition(id);
    if (definition.newsletter && context.unsubscribeUrl) {
      headers['List-Unsubscribe'] = sanitizeHeader(
        `<${context.unsubscribeUrl}>`,
      );
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }

    return { subject, html, text, headers };
  }

  private load(): void {
    const root = join(__dirname, '../../templates');
    this.registerPartials(join(root, 'partials'));
    this.registerLayout(join(root, 'layouts', 'base.hbs'));

    for (const id of TEMPLATE_IDS) {
      const dir = join(root, 'emails', id);
      this.compiled.set(id, {
        subject: this.compileFile(join(dir, 'subject.hbs')),
        html: this.compileFile(join(dir, 'html.hbs')),
        text: this.compileFile(join(dir, 'text.hbs')),
      });
    }
  }

  private registerPartials(dir: string): void {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.hbs')) continue;
      const name = file.slice(0, -4);
      this.handlebars.registerPartial(
        name,
        readFileSync(join(dir, file), 'utf8'),
      );
    }
  }

  private registerLayout(path: string): void {
    this.handlebars.registerPartial('layout', readFileSync(path, 'utf8'));
  }

  private compileFile(path: string): Handlebars.TemplateDelegate {
    return this.compileSource(readFileSync(path, 'utf8'));
  }

  private compileSource(source: string): Handlebars.TemplateDelegate {
    return this.handlebars.compile(source, {
      strict: true,
      noEscape: false,
    });
  }

  private registerHelpers(): void {
    this.handlebars.registerHelper(
      'formatDate',
      (value: unknown, timezone?: unknown) => {
        if (value === null || value === undefined || value === '') return '';
        const date =
          value instanceof Date ? value : new Date(displayValue(value));
        if (Number.isNaN(date.getTime())) return displayValue(value);
        return new Intl.DateTimeFormat('en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone:
            typeof timezone === 'string' && timezone.length > 0
              ? timezone
              : this.config.clinic.timezone,
        }).format(date);
      },
    );

    this.handlebars.registerHelper(
      'formatMoney',
      (value: unknown, currency?: unknown) => {
        const amount = Number(value);
        if (!Number.isFinite(amount)) return displayValue(value);
        const code =
          typeof currency === 'string' && currency.length > 0
            ? currency.toUpperCase()
            : 'GBP';
        return new Intl.NumberFormat('en-GB', {
          style: 'currency',
          currency: code,
        }).format(amount);
      },
    );

    this.handlebars.registerHelper('url', (path: unknown) => {
      const value = displayValue(path);
      if (/^https?:\/\//i.test(value)) return value;
      return `${this.config.email.appPublicUrl}/${value.replace(/^\/+/, '')}`;
    });

    this.handlebars.registerHelper('clinic', (key?: unknown) => {
      if (typeof key === 'string' && key.length > 0) {
        return (this.config.clinic as unknown as Record<string, unknown>)[key];
      }
      return this.config.clinic.name;
    });
  }
}
