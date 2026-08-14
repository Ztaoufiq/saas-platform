import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

describe('App e2e (sans base de données)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('valide le payload du tenant (400 si invalide)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .send({ name: 'x', slug: 'INVALID_SLUG!' });

    expect(res.status).toBe(400);
  });

  it('retourne 404 JSON sur une route inconnue', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/inconnu');
    expect(res.status).toBe(404);
  });

  it('expose la doc Swagger', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs');
    expect(res.status).toBe(200);
  });
});
