import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { OBJECT_STORAGE } from '../src/core/application/ports/object-storage';
import type {
  ObjectStorage,
  ObjectStorageHead,
  PresignedUpload,
} from '../src/core/application/ports/object-storage';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

describe('Project attachments e2e (AWS-4b)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let tenantAId: string;
  let tenantBId: string;
  let tokenOwnerA: string;
  let tokenMemberA: string;
  let tokenOwnerB: string;
  let objectStorage: jest.Mocked<ObjectStorage>;
  let presignExpired = false;

  const attachmentBody = {
    fileName: '../../report.pdf',
    contentType: 'application/pdf',
    contentLength: 1234,
    checksumSha256: CHECKSUM,
  };

  beforeAll(async () => {
    jest.setTimeout(30_000);

    objectStorage = {
      put: jest.fn(),
      get: jest.fn(),
      delete: jest.fn(),
      head: jest.fn(),
      presignPut: jest.fn(),
      presignGet: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OBJECT_STORAGE)
      .useValue(objectStorage)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    dataSource = app.get(DataSource);

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    jwt = new JwtService({ secret });

    const onboardingToken = jwt.sign({
      sub: 'onboarding',
      tenantId: 'tenant-a',
      email: 'onboarding@acme.test',
      role: 'member',
    });

    await dataSource.query(
      'TRUNCATE TABLE project_attachments, projects CASCADE',
    );
    await dataSource.query('TRUNCATE TABLE users CASCADE');
    await dataSource.query('TRUNCATE TABLE tenants CASCADE');

    const createA = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Attachments Tenant A', slug: 'attachments-tenant-a' });
    if (createA.status !== 201) {
      throw new Error(`Tenant A creation failed: ${JSON.stringify(createA.body)}`);
    }

    const createB = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Attachments Tenant B', slug: 'attachments-tenant-b' });
    if (createB.status !== 201) {
      throw new Error(`Tenant B creation failed: ${JSON.stringify(createB.body)}`);
    }

    tenantAId = createA.body.id as string;
    tenantBId = createB.body.id as string;

    const sign = (sub: string, tenantId: string, role: string) =>
      jwt.sign({ sub, tenantId, email: `${sub}@acme.test`, role });

    tokenOwnerA = sign('owner-a', tenantAId, 'owner');
    tokenMemberA = sign('member-a', tenantAId, 'member');
    tokenOwnerB = sign('owner-b', tenantBId, 'owner');
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    presignExpired = false;
    objectStorage.presignPut.mockImplementation(
      async (input): Promise<PresignedUpload> => {
        return {
          key: `tenants/${input.tenantId}/projects/${input.projectId}/${input.attachmentId}`,
          url: presignExpired
            ? 'https://s3.example.com/signed?X-Amz-Date=20200101T000000Z&X-Amz-Expires=300'
            : 'https://s3.example.com/signed',
          method: 'PUT',
          headers: { 'Content-Type': input.contentType },
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
          fileName: input.fileName,
        };
      },
    );
    objectStorage.head.mockResolvedValue(null);
    objectStorage.delete.mockResolvedValue(undefined);
    await dataSource.query(
      'TRUNCATE TABLE project_attachments, projects CASCADE',
    );
  });

  async function createProjectFor(
    token: string,
    tenantId: string,
    slug: string,
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${token}`)
      .set('x-tenant-id', tenantId)
      .send({ name: 'Attachments project', slug });
    if (res.status !== 201) {
      throw new Error(`Project creation failed: ${JSON.stringify(res.body)}`);
    }
    return res.body.id as string;
  }

  async function createAttachmentFor(
    token: string,
    tenantId: string,
    projectId: string,
  ) {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-tenant-id', tenantId)
      .send(attachmentBody);
    if (res.status !== 201) {
      throw new Error(`Attachment creation failed: ${JSON.stringify(res.body)}`);
    }
    return res.body as {
      attachment: {
        id: string;
        projectId: string;
        tenantId: string;
        fileName: string;
        status: string;
      };
      upload: Record<string, unknown>;
    };
  }

  it('crée une pièce jointe PENDING et un presigned upload (201)', async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-a');

    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId)
      .send(attachmentBody);

    expect(res.status).toBe(201);
    expect(res.body.attachment).toMatchObject({
      projectId,
      tenantId: tenantAId,
      fileName: 'report.pdf',
      contentType: 'application/pdf',
      contentLength: 1234,
      checksumSha256: CHECKSUM,
      status: 'pending',
    });
    expect(res.body.attachment.id).toEqual(expect.any(String));
    expect(res.body.upload).toMatchObject({
      url: expect.any(String),
      method: 'PUT',
      expiresAt: expect.any(String),
      fileName: 'report.pdf',
    });

    // The internal storage key is never exposed to the client.
    expect(res.body.attachment.objectKey).toBeUndefined();
    expect(res.body.attachment.version).toBeUndefined();
    expect(res.body.attachment.domainEvents).toBeUndefined();
    expect(res.body.upload.key).toBeUndefined();

    expect(objectStorage.presignPut).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenantAId,
        projectId,
        attachmentId: res.body.attachment.id,
        fileName: 'report.pdf',
        contentType: 'application/pdf',
        contentLength: 1234,
        checksumSha256: CHECKSUM,
      }),
    );
  });

  it('liste les pièces jointes du projet (200)', async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-list');
    const first = await createAttachmentFor(tokenMemberA, tenantAId, projectId);
    const second = await createAttachmentFor(tokenOwnerA, tenantAId, projectId);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items.map((item: { id: string }) => item.id)).toEqual([
      first.attachment.id,
      second.attachment.id,
    ]);
    expect(res.body.items[0].status).toBe('pending');
    expect(res.body.items[0].objectKey).toBeUndefined();
  });

  it("confirme l'upload et active la pièce jointe (200, idempotent)", async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-confirm');
    const created = await createAttachmentFor(
      tokenMemberA,
      tenantAId,
      projectId,
    );

    objectStorage.head.mockResolvedValue({
      key: `tenants/${tenantAId}/projects/${projectId}/${created.attachment.id}`,
      bucket: 'test-bucket',
      contentType: 'application/pdf',
      contentLength: 1234,
      metadata: {},
    } as ObjectStorageHead);

    const confirm = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${projectId}/attachments/${created.attachment.id}/confirm`,
      )
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);

    expect(confirm.status).toBe(200);
    expect(confirm.body.status).toBe('active');
    expect(confirm.body.objectKey).toBeUndefined();
    expect(objectStorage.head).toHaveBeenCalledWith({
      tenantId: tenantAId,
      projectId,
      key: `tenants/${tenantAId}/projects/${projectId}/${created.attachment.id}`,
    });

    const again = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${projectId}/attachments/${created.attachment.id}/confirm`,
      )
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);

    expect(again.status).toBe(200);
    expect(again.body.status).toBe('active');
    expect(objectStorage.head).toHaveBeenCalledTimes(1);
  });

  it("refuse la confirmation quand l'objet est absent (409 OBJECT_MISSING)", async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-missing');
    const created = await createAttachmentFor(
      tokenMemberA,
      tenantAId,
      projectId,
    );
    objectStorage.head.mockResolvedValue(null);

    const res = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${projectId}/attachments/${created.attachment.id}/confirm`,
      )
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: 'PROJECT_ATTACHMENT.OBJECT_MISSING',
    });
  });

  it('refuse la confirmation quand la taille stockée diverge (409 INTEGRITY)', async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-integrity');
    const created = await createAttachmentFor(
      tokenMemberA,
      tenantAId,
      projectId,
    );

    objectStorage.head.mockResolvedValue({
      key: `tenants/${tenantAId}/projects/${projectId}/${created.attachment.id}`,
      bucket: 'test-bucket',
      contentType: 'application/pdf',
      contentLength: 999,
      metadata: {},
    } as ObjectStorageHead);

    const res = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${projectId}/attachments/${created.attachment.id}/confirm`,
      )
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'PROJECT_ATTACHMENT.INTEGRITY' });
  });

  it('supprime une pièce jointe (204) et refuse un membre (403)', async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-delete');
    const created = await createAttachmentFor(
      tokenOwnerA,
      tenantAId,
      projectId,
    );

    const forbidden = await request(app.getHttpServer())
      .delete(
        `/api/v1/projects/${projectId}/attachments/${created.attachment.id}`,
      )
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);

    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toMatchObject({
      error: 'Authorization.FORBIDDEN',
    });

    const del = await request(app.getHttpServer())
      .delete(
        `/api/v1/projects/${projectId}/attachments/${created.attachment.id}`,
      )
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(del.status).toBe(204);
    expect(objectStorage.delete).toHaveBeenCalledWith({
      tenantId: tenantAId,
      projectId,
      key: `tenants/${tenantAId}/projects/${projectId}/${created.attachment.id}`,
    });
  });

  it('isolation : tenant B ne peut ni lister, ni créer, ni confirmer, ni supprimer sur le projet de A (404)', async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-isolation');
    const created = await createAttachmentFor(
      tokenOwnerA,
      tenantAId,
      projectId,
    );

    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .set('x-tenant-id', tenantBId);
    expect(list.status).toBe(404);
    expect(list.body).toMatchObject({ error: 'Project.NOT_FOUND' });

    const create = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .set('x-tenant-id', tenantBId)
      .send(attachmentBody);
    expect(create.status).toBe(404);

    const confirm = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${projectId}/attachments/${created.attachment.id}/confirm`,
      )
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .set('x-tenant-id', tenantBId);
    expect(confirm.status).toBe(404);

    const del = await request(app.getHttpServer())
      .delete(
        `/api/v1/projects/${projectId}/attachments/${created.attachment.id}`,
      )
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .set('x-tenant-id', tenantBId);
    expect(del.status).toBe(404);

    // Tenant A's attachment was left untouched.
    const stillThere = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);
    expect(stillThere.status).toBe(200);
    expect(stillThere.body.items).toHaveLength(1);
    expect(objectStorage.delete).not.toHaveBeenCalled();
  });

  it('rejette une URL présignée expirée (409 OBJECT_STORAGE.INVALID_REQUEST)', async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-expired');
    presignExpired = true;

    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId)
      .send(attachmentBody);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: 'OBJECT_STORAGE.INVALID_REQUEST',
    });

    // No PENDING row: the expired URL never produced a persisted attachment.
    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);
    expect(list.status).toBe(200);
    expect(list.body.items).toEqual([]);
  });

  it('exige un JWT valide et un tenant cohérent (401)', async () => {
    const noAuth = await request(app.getHttpServer()).get(
      '/api/v1/projects/00000000-0000-4000-8000-000000000000/attachments',
    );
    expect(noAuth.status).toBe(401);

    const wrongTenant = await request(app.getHttpServer())
      .get('/api/v1/projects/00000000-0000-4000-8000-000000000000/attachments')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantBId);
    expect(wrongTenant.status).toBe(401);
  });

  it('refuse la création avec une taille ou un checksum invalides (400)', async () => {
    const projectId = await createProjectFor(tokenOwnerA, tenantAId, 'attachments-invalid');

    const tooLarge = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId)
      .send({ ...attachmentBody, contentLength: 25 * 1024 * 1024 + 1 });
    expect(tooLarge.status).toBe(400);

    const badChecksum = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/attachments`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId)
      .send({ ...attachmentBody, checksumSha256: 'nope' });
    expect(badChecksum.status).toBe(400);

    expect(objectStorage.presignPut).not.toHaveBeenCalled();
  });
});
