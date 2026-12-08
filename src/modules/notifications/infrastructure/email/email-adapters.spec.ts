import {
  buildAppConfig,
  EnvVariables,
  type AppConfig,
} from '../../../../config/config.types';
import { ConsoleEmailAdapter } from './console-email.adapter';
import { NodemailerEmailAdapter } from './nodemailer-email.adapter';

function config(overrides: Partial<EnvVariables> = {}): AppConfig {
  const env = new EnvVariables();
  env.EMAIL_TRANSPORT = 'json';
  Object.assign(env, overrides);
  return buildAppConfig(env);
}

describe('email adapters', () => {
  it('sends through the JSON transport without touching the network', async () => {
    const adapter = new NodemailerEmailAdapter(config());
    const result = await adapter.send({
      to: 'owner@example.com',
      subject: 'Test',
      text: 'Hello',
      html: '<p>Hello</p>',
    });
    expect(result.messageId).toEqual(expect.any(String));
    expect(result.messageId.length).toBeGreaterThan(0);
    adapter.onModuleDestroy();
  });

  it('reports JSON transport as disabled readiness', async () => {
    const adapter = new NodemailerEmailAdapter(config());
    await expect(adapter.health()).resolves.toMatchObject({
      status: 'disabled',
      configured: true,
    });
    adapter.onModuleDestroy();
  });

  it('reports an unreachable SMTP server as degraded, not down', async () => {
    const adapter = new NodemailerEmailAdapter(
      config({
        EMAIL_TRANSPORT: 'smtp',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '1',
        SMTP_SECURE: 'false',
      }),
    );
    await expect(adapter.health()).resolves.toMatchObject({
      status: 'degraded',
      configured: true,
    });
    adapter.onModuleDestroy();
  }, 20_000);

  it('console transport logs and is disabled for readiness', async () => {
    const adapter = new ConsoleEmailAdapter();
    const result = await adapter.send({
      to: 'owner@example.com',
      subject: 'Test',
      text: 'Hello',
    });
    expect(result.messageId).toMatch(/^console-/);
    await expect(adapter.health()).resolves.toMatchObject({
      status: 'disabled',
      configured: true,
    });
  });
});
