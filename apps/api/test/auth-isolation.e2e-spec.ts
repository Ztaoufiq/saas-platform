import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

describe('Auth isolation e2e (tenant-isolation)', () => {
  let app: INestApplication;
  let tokenA: string;

  beforeAll(async () => {
    jest.setTimeout(30_000);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    const jwt = new JwtService({ secret });
    tokenA = jwt.sign({
      sub: 'user-a',
      tenantId: 'tenant-a',
      email: 'user-a@acme.test',
      role: 'member',
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  const getMe = (token?: string, tenantId?: string) => {
    let req = request(app.getHttpServer()).get('/api/v1/users/me');
    if (token) {
      req = req.set('Authorization', `Bearer ${token}`);
    }
    if (tenantId) {
      req = req.set('x-tenant-id', tenantId);
    }
    return req;
  };

  it('accepte le JWT de tenant-a avec le bon header (200)', async () => {
    const res = await getMe(tokenA, 'tenant-a');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: 'user-a',
      tenantId: 'tenant-a',
      email: 'user-a@acme.test',
      role: 'member',
    });
  });

  it('rejette le JWT de tenant-a pour tenant-b (401)', async () => {
    const res = await getMe(tokenA, 'tenant-b');

    expect(res.status).toBe(401);
  });

  it('exige le header x-tenant-id (401)', async () => {
    const res = await getMe(tokenA);

    expect(res.status).toBe(401);
  });

  it('exige un JWT valide (401)', async () => {
    const res = await getMe(undefined, 'tenant-a');

    expect(res.status).toBe(401);
  });
});
