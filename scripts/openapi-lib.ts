import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { OpenAPIObject } from '@nestjs/swagger';
import { stringify } from 'yaml';
import { AppModule } from '../src/app.module';
import { buildOpenApiDocument } from '../src/openapi/openapi-document';

export const API_ROOT = join(__dirname, '..');
export const DIST_DIR = join(API_ROOT, 'dist');
export const LIVE_PATH = join(DIST_DIR, 'openapi.json');
export const BASELINE_PATH = join(API_ROOT, 'openapi', 'baseline.json');
export const DOCS_REPO =
  process.env.DOCS_REPO_PATH ??
  join(API_ROOT, '..', 'ruby-veterinary-docs');
export const DOCS_OPENAPI_DIR = join(DOCS_REPO, 'openapi');
export const DOCS_CANONICAL_PATH = join(DOCS_OPENAPI_DIR, 'openapi.json');

interface DomainFile {
  readonly file: string;
  readonly title: string;
  readonly tags: readonly string[];
}

/**
 * One generated YAML view per documentation domain. The JSON document remains
 * canonical; these files exist because the docs site links to domain-scoped
 * contracts.
 */
export const DOMAIN_FILES: readonly DomainFile[] = [
  { file: 'health.yaml', title: 'Health API', tags: ['Health'] },
  { file: 'auth.yaml', title: 'Auth API', tags: ['Auth'] },
  {
    file: 'clinic-content.yaml',
    title: 'Clinic Content API',
    tags: ['Clinic'],
  },
  {
    file: 'commerce.yaml',
    title: 'Commerce API',
    tags: ['Catalog', 'Cart', 'Checkout', 'Subscriptions', 'Orders'],
  },
  { file: 'intake.yaml', title: 'Intake API', tags: ['Intake'] },
  {
    file: 'client-records.yaml',
    title: 'Client & Patient Records API',
    tags: ['Client & Patient Records'],
  },
  { file: 'pharmacy.yaml', title: 'Pharmacy API', tags: ['Pharmacy'] },
  {
    file: 'messaging.yaml',
    title: 'Messaging API',
    tags: ['Chat Sessions', 'Admin AI Documents', 'Telegram Webhook'],
  },
  {
    file: 'publishing.yaml',
    title: 'Publishing API',
    tags: ['Publishing'],
  },
  {
    file: 'notifications.yaml',
    title: 'Notifications API',
    tags: ['Notifications'],
  },
  { file: 'webhooks.yaml', title: 'Webhooks API', tags: ['Webhooks'] },
  { file: 'operations.yaml', title: 'Operations API', tags: ['Operations'] },
];

export async function createLiveDocument(): Promise<{
  app: INestApplication;
  document: OpenAPIObject;
}> {
  process.env.JOBS_ENABLED = process.env.JOBS_ENABLED ?? 'false';
  process.env.OUTBOX_POLL_MS = process.env.OUTBOX_POLL_MS ?? '0';
  process.env.SWAGGER_ENABLED = process.env.SWAGGER_ENABLED ?? 'false';

  const app = await NestFactory.create(AppModule, {
    logger: false,
    // Nest otherwise aborts the process without a message when config
    // validation fails, which makes CI failures impossible to diagnose.
    abortOnError: false,
  });
  await app.init();
  const document = buildOpenApiDocument(app);
  return { app, document };
}

export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf-8')) as T;
}

export function domainDocument(
  document: OpenAPIObject,
  domain: DomainFile,
): OpenAPIObject {
  const paths: OpenAPIObject['paths'] = {};
  for (const [path, item] of Object.entries(document.paths ?? {})) {
    const filtered: Record<string, unknown> = {};
    for (const [method, operation] of Object.entries(item)) {
      if (!operation || typeof operation !== 'object') continue;
      const tags = (operation as { tags?: string[] }).tags ?? [];
      if (tags.some((tag) => domain.tags.includes(tag))) {
        filtered[method] = operation;
      }
    }
    if (Object.keys(filtered).length > 0) {
      paths[path] = filtered as never;
    }
  }

  return {
    ...document,
    info: {
      ...document.info,
      title: `ruby-veterinary ${domain.title}`,
    },
    tags: (document.tags ?? []).filter((tag) => domain.tags.includes(tag.name)),
    paths,
  };
}

export function writeDomainYaml(document: OpenAPIObject): string[] {
  const written: string[] = [];
  mkdirSync(DOCS_OPENAPI_DIR, { recursive: true });
  for (const domain of DOMAIN_FILES) {
    const scoped = domainDocument(document, domain);
    const outPath = join(DOCS_OPENAPI_DIR, domain.file);
    writeFileSync(outPath, stringify(scoped, { lineWidth: 100 }));
    written.push(outPath);
  }
  return written;
}

export function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
