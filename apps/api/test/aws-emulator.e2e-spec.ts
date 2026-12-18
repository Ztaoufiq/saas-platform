import { randomUUID } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { S3ObjectStorage } from '../src/infra/storage/s3-object-storage';
import { SesEmailSender } from '../src/infra/email/ses-email.sender';
import { AwsModule } from '../src/infra/aws/aws.module';
import { AWS_S3_CLIENT } from '../src/infra/aws/aws.tokens';
import { buildAwsConfig } from '../src/config/aws-config';
import { emailConfig } from '../src/config/configuration';

const enabled = process.env.AWS_EMULATOR_E2E === 'true';
const describeEmulator = enabled ? describe : describe.skip;

describeEmulator('AWS emulator smoke (gated)', () => {
  let storage: S3ObjectStorage;
  let sender: SesEmailSender;

  beforeAll(async () => {
    // Le script scripts/aws-emulator-env.sh doit avoir été sourcé avant le test.
    // On s'appuie sur la config AWS réelle (endpoint/region/CA via env process).
    process.env.AWS_USE_EMULATOR = process.env.AWS_USE_EMULATOR ?? 'true';
    process.env.AWS_ENDPOINT_URL =
      process.env.AWS_ENDPOINT_URL ?? 'https://127.0.0.1:9297';
    process.env.AWS_REGION = process.env.AWS_REGION ?? 'eu-west-1';
    process.env.AWS_DEFAULT_REGION =
      process.env.AWS_DEFAULT_REGION ?? process.env.AWS_REGION;
    process.env.AWS_S3_BUCKET =
      process.env.AWS_S3_BUCKET ?? 'saas-assets-local';
    process.env.AWS_S3_FORCE_PATH_STYLE =
      process.env.AWS_S3_FORCE_PATH_STYLE ?? 'true';
    process.env.SES_FROM =
      process.env.SES_FROM ?? process.env.AWS_SES_FROM_ADDRESS ?? 'noreply@example.test';
    process.env.AWS_SES_FROM_ADDRESS =
      process.env.AWS_SES_FROM_ADDRESS ?? process.env.SES_FROM;

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [() => ({ aws: buildAwsConfig(process.env) }), emailConfig],
        }),
        AwsModule,
      ],
      providers: [S3ObjectStorage, SesEmailSender],
    }).compile();

    storage = moduleRef.get(S3ObjectStorage);
    sender = moduleRef.get(SesEmailSender);

    // S'assure que le client est bien résolu (fail-fast utile).
    const s3 = moduleRef.get(AWS_S3_CLIENT, { strict: false });
    expect(s3).toBeDefined();
  });

  it('S3 put/get/head/delete against emulator endpoint', async () => {
    const tenantId = 'tenant-smoke';
    const projectId = 'project-smoke';
    const attachmentId = randomUUID();
    const key = `tenants/${tenantId}/projects/${projectId}/${attachmentId}`;
    const body = Buffer.from(`aws14-smoke-${attachmentId}`);

    const put = await storage.put({
      tenantId,
      projectId,
      attachmentId,
      body,
      contentType: 'text/plain',
      contentLength: body.byteLength,
    });
    expect(put.key).toBe(key);

    const head = await storage.head({ tenantId, projectId, key });
    expect(head).not.toBeNull();
    expect(head?.contentLength).toBe(body.byteLength);

    const got = await storage.get({ tenantId, projectId, key });
    expect(got).not.toBeNull();
    expect(Buffer.from(got!.body).toString('utf8')).toBe(body.toString('utf8'));

    await storage.delete({ tenantId, projectId, key });
    const afterDelete = await storage.head({ tenantId, projectId, key });
    expect(afterDelete).toBeNull();
  });

  it('SES send against emulator endpoint', async () => {
    await expect(
      sender.send({
        to: 'smoke-recipient@example.test',
        subject: 'AWS-14 emulator e2e smoke',
        text: 'Message de smoke test (dev/test).',
      }),
    ).resolves.toBeUndefined();
  });
});
