import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  EnvVariables,
  buildAppConfig,
} from '../src/config/config.types';
import { TemplateRenderer } from '../src/modules/notifications/infrastructure/templates/template-renderer';
import {
  TEMPLATE_FIXTURES,
} from '../src/modules/notifications/templates/fixtures';
import type { TemplateId } from '../src/modules/notifications/templates/contexts';

/**
 * Renders every fixture into dist/email-previews/<template-id>/. This script is
 * intentionally independent of Nest so previews are cheap and deterministic.
 */
function main(): void {
  const env = plainToInstance(EnvVariables, process.env, {
    enableImplicitConversion: false,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const messages = errors
      .map((error) => Object.values(error.constraints ?? {}).join('; '))
      .join('\n  ');
    throw new Error(`Invalid environment configuration:\n  ${messages}`);
  }

  const config = buildAppConfig(env);
  const renderer = new TemplateRenderer(config);
  renderer.onModuleInit();

  const root = join(__dirname, '..', 'dist', 'email-previews');
  for (const [id, context] of Object.entries(TEMPLATE_FIXTURES)) {
    const dir = join(root, id);
    mkdirSync(dir, { recursive: true });
    const rendered = renderer.render(id as TemplateId, context);
    writeFileSync(join(dir, 'subject.txt'), `${rendered.subject}\n`);
    writeFileSync(join(dir, 'email.html'), rendered.html);
    writeFileSync(join(dir, 'email.txt'), `${rendered.text}\n`);
    const headers = Object.entries(rendered.headers)
      .map(([name, value]) => `${name}: ${value}`)
      .join('\n');
    if (headers) writeFileSync(join(dir, 'headers.txt'), `${headers}\n`);
  }
  console.log(`Rendered ${Object.keys(TEMPLATE_FIXTURES).length} email previews to ${root}`);
}

main();
