import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { SkipThrottle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import {
  buildThrottlerOptions,
  throttleConfig,
} from './config/configuration';

// Behavioral tests for the global rate-limiting wiring. They mirror the
// AppModule setup (env-driven throttlers + APP_GUARD) without booting any
// database, so they run as plain unit specs.
@Controller()
class ThrottleProbeController {
  @Get('probe/limited')
  limited(): { ok: true } {
    return { ok: true };
  }

  @Get('probe/skipped')
  @SkipThrottle()
  skipped(): { ok: true } {
    return { ok: true };
  }
}

@Module({
  imports: [
    // cache: false so each test instance re-reads the environment variables
    // set just before module creation; ignoreEnvFile keeps runs hermetic.
    ConfigModule.forRoot({
      isGlobal: true,
      cache: false,
      ignoreEnvFile: true,
      load: [throttleConfig],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildThrottlerOptions,
    }),
  ],
  controllers: [ThrottleProbeController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class ThrottleProbeModule {}

describe('global throttling wiring', () => {
  const throttleEnvKeys = [
    'THROTTLE_ENABLED',
    'THROTTLE_TTL_SECONDS',
    'THROTTLE_LIMIT',
  ];
  let savedEnv: Record<string, string | undefined>;

  beforeAll(() => {
    savedEnv = Object.fromEntries(
      throttleEnvKeys.map((key) => [key, process.env[key]]),
    );
  });

  afterAll(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  async function initApp(
    env: Record<string, string>,
  ): Promise<INestApplication> {
    for (const key of throttleEnvKeys) {
      delete process.env[key];
    }
    Object.assign(process.env, env);

    const moduleRef = await Test.createTestingModule({
      imports: [ThrottleProbeModule],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    return app;
  }

  it('returns 429 once the per-IP limit is reached', async () => {
    const app = await initApp({
      THROTTLE_LIMIT: '2',
      THROTTLE_TTL_SECONDS: '60',
    });

    const server = app.getHttpServer();
    await request(server).get('/probe/limited').expect(200);
    await request(server)
      .get('/probe/limited')
      .expect(200)
      .expect('X-RateLimit-Limit', '2')
      .expect('X-RateLimit-Remaining', '0');

    await request(server).get('/probe/limited').expect(429);

    await app.close();
  });

  it('never throttles routes marked with @SkipThrottle', async () => {
    const app = await initApp({
      THROTTLE_LIMIT: '1',
      THROTTLE_TTL_SECONDS: '60',
    });

    const server = app.getHttpServer();
    // Exhaust the shared per-IP bucket on the throttled route...
    await request(server).get('/probe/limited').expect(200);
    await request(server).get('/probe/limited').expect(429);
    // ...the skipped route must stay reachable.
    for (let i = 0; i < 5; i += 1) {
      await request(server).get('/probe/skipped').expect(200);
    }

    await app.close();
  });

  it('disables throttling entirely when THROTTLE_ENABLED=false', async () => {
    const app = await initApp({
      THROTTLE_ENABLED: 'false',
      THROTTLE_LIMIT: '1',
      THROTTLE_TTL_SECONDS: '60',
    });

    const server = app.getHttpServer();
    for (let i = 0; i < 5; i += 1) {
      await request(server).get('/probe/limited').expect(200);
    }

    await app.close();
  });
});
