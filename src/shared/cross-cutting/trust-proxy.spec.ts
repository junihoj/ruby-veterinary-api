import { Controller, Get, Module, Req } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request } from 'express';
import request from 'supertest';
import { configureTrustProxy } from './trust-proxy';

jest.setTimeout(30_000);

interface IpBody {
  ip?: string;
  ips: string[];
}

@Controller('ip')
class IpController {
  @Get()
  read(@Req() req: Request): { ip: string | undefined; ips: string[] } {
    return { ip: req.ip, ips: req.ips };
  }
}

@Module({ controllers: [IpController] })
class TrustProxyTestModule {}

async function boot(trustProxy: boolean): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [TrustProxyTestModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  configureTrustProxy(app, trustProxy);
  await app.init();
  return app;
}

describe('configureTrustProxy', () => {
  it('sets a numeric hop count only when enabled', () => {
    const set = jest.fn();
    configureTrustProxy({ set }, true);
    expect(set).toHaveBeenCalledWith('trust proxy', 1);

    const untouched = jest.fn();
    configureTrustProxy({ set: untouched }, false);
    expect(untouched).not.toHaveBeenCalled();
  });

  it('derives req.ip from the right-most X-Forwarded-For entry behind one proxy', async () => {
    const app = await boot(true);
    try {
      const forwarded = await request(app.getHttpServer())
        .get('/ip')
        .set('X-Forwarded-For', '198.51.100.7, 203.0.113.9')
        .expect(200);
      expect(forwarded.body as IpBody).toEqual({
        ip: '203.0.113.9',
        ips: ['203.0.113.9'],
      });

      // A client-supplied left-most value cannot change the resolved IP.
      const spoofed = await request(app.getHttpServer())
        .get('/ip')
        .set('X-Forwarded-For', '192.0.2.44, 203.0.113.9')
        .expect(200);
      expect(spoofed.body as IpBody).toEqual({
        ip: '203.0.113.9',
        ips: ['203.0.113.9'],
      });
    } finally {
      await app.close();
    }
  });

  it('ignores X-Forwarded-For when proxy trust is disabled', async () => {
    const app = await boot(false);
    try {
      const res = await request(app.getHttpServer())
        .get('/ip')
        .set('X-Forwarded-For', '198.51.100.7, 203.0.113.9')
        .expect(200);
      const body = res.body as IpBody;
      expect(body.ip).not.toBe('203.0.113.9');
      expect(body.ip).not.toBe('198.51.100.7');
      expect(body.ip).toMatch(/127\.0\.0\.1$/);
      expect(body.ips).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
