import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import {
  UserEntity,
  UserRoleColumn,
} from '../src/infra/persistence/typeorm/user.entity';

describe('Users e2e (members management)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let tenantAId: string;
  let tenantBId: string;
  let tokenOwnerA: string;
  let tokenAdminA: string;
  let tokenMemberA: string;
  let tokenB: string;

  const ownerA = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'owner-a@acme.test',
  };
  const adminA = {
    id: '00000000-0000-4000-8000-000000000004',
    email: 'admin-a@acme.test',
  };
  const memberA = {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'member-a@acme.test',
  };
  const memberB = {
    id: '00000000-0000-4000-8000-000000000003',
    email: 'member-b@acme.test',
  };

  async function seedUsers(): Promise<void> {
    const usersRepo = dataSource.getRepository(UserEntity);
    await usersRepo.save([
      usersRepo.create({
        id: ownerA.id,
        tenantId: tenantAId,
        email: ownerA.email,
        displayName: 'Owner A',
        role: UserRoleColumn.Owner,
      }),
      usersRepo.create({
        id: adminA.id,
        tenantId: tenantAId,
        email: adminA.email,
        displayName: 'Admin A',
        role: UserRoleColumn.Admin,
      }),
      usersRepo.create({
        id: memberA.id,
        tenantId: tenantAId,
        email: memberA.email,
        displayName: 'Member A',
        role: UserRoleColumn.Member,
      }),
      usersRepo.create({
        id: memberB.id,
        tenantId: tenantBId,
        email: memberB.email,
        displayName: 'Member B',
        role: UserRoleColumn.Member,
      }),
    ]);
  }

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

    dataSource = app.get(DataSource);

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    jwt = new JwtService({ secret });

    // JWT « onboarding » : l'utilisateur n'a pas encore de tenant.
    const onboardingToken = jwt.sign({
      sub: 'onboarding',
      tenantId: 'tenant-a',
      email: 'onboarding@acme.test',
      role: 'member',
    });

    const createA = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Users Tenant A', slug: 'users-tenant-a' });

    if (createA.status !== 201) {
      throw new Error(`Tenant A creation failed: ${JSON.stringify(createA.body)}`);
    }

    const createB = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Users Tenant B', slug: 'users-tenant-b' });

    if (createB.status !== 201) {
      throw new Error(`Tenant B creation failed: ${JSON.stringify(createB.body)}`);
    }

    tenantAId = createA.body.id as string;
    tenantBId = createB.body.id as string;

    const sign = (sub: string, tenantId: string, role: string) =>
      jwt.sign({ sub, tenantId, email: `${sub}@acme.test`, role });

    tokenOwnerA = sign(ownerA.id, tenantAId, 'owner');
    tokenAdminA = sign(adminA.id, tenantAId, 'admin');
    tokenMemberA = sign(memberA.id, tenantAId, 'member');
    tokenB = sign('owner-b', tenantBId, 'owner');

    await seedUsers();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  // Ne truncater QUE users : les tenants créés en beforeAll doivent rester.
  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE users CASCADE');
    await seedUsers();
  });

  it('liste les membres (200) : uniquement ceux du tenant A', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);
    const emails = res.body.map((user: { email: string }) => user.email);
    expect(emails).toEqual(
      expect.arrayContaining([ownerA.email, adminA.email, memberA.email]),
    );
    expect(emails).not.toContain(memberB.email);
  });

  it('modifie le rôle d’un membre (200 PATCH) quand l’acteur est owner', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'admin' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: memberA.id, role: 'admin' });
  });

  it('modifie le rôle d’un membre (200 PATCH) quand l’acteur est admin', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'member' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: memberA.id, role: 'member' });
  });

  it('refuse qu’un admin attribue le rôle owner à un membre (403)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'owner' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('refuse la modification du rôle par un membre (403 User.FORBIDDEN)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'admin' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('refuse que l’acteur modifie son propre rôle (403)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${ownerA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'member' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('refuse qu’un admin modifie un owner (403)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${ownerA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'member' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('rejette un rôle invalide (400)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'superadmin' });

    expect(res.status).toBe(400);
  });

  it('supprime un membre (204 DELETE) quand l’acteur est owner', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(204);

    const list = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(list.body).toHaveLength(2);
    const ids = list.body.map((user: { id: string }) => user.id);
    expect(ids).toContain(ownerA.id);
    expect(ids).toContain(adminA.id);
    expect(ids).not.toContain(memberA.id);
  });

  it('refuse que l’acteur se supprime lui-même (403 User.FORBIDDEN)', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${ownerA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('supprime un membre (204 DELETE) quand l’acteur est admin', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(204);

    const list = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(list.body).toHaveLength(2);
    const ids = list.body.map((user: { id: string }) => user.id);
    expect(ids).toContain(ownerA.id);
    expect(ids).toContain(adminA.id);
    expect(ids).not.toContain(memberA.id);
  });

  it('refuse qu’un admin supprime un owner (403)', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${ownerA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('renvoie 404 si la cible PATCH n’existe pas dans le tenant', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/v1/users/99999999-9999-4999-8999-999999999999')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'admin' });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'User.NOT_FOUND' });
  });

  it('isolation : un membre d’un autre tenant est introuvable (404)', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${memberB.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'User.NOT_FOUND' });
  });

  it('exige un JWT valide (401)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/users');

    expect(res.status).toBe(401);
  });
});
