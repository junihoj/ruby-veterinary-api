import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { StaffBootstrapService } from '../src/modules/identity/application/services/staff-bootstrap.service';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : undefined;
}

async function main(): Promise<void> {
  const email = arg('email');
  const password = arg('password');
  const displayName = arg('name');
  if (!email || !password) {
    console.error(
      'Usage: pnpm staff:bootstrap --email <email> --password <password> [--name <name>]',
    );
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const service = app.get(StaffBootstrapService);
    const result = await service.bootstrap({
      email,
      password,
      ...(displayName ? { displayName } : {}),
    });
    console.log(result.message);
    if (result.userId) {
      console.log(`User id: ${result.userId}`);
    }
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Staff bootstrap failed.',
  );
  process.exitCode = 1;
});
