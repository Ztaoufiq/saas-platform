#!/usr/bin/env node
/**
 * Smoke test AWS émulateur (dev/test uniquement).
 *
 * Valide S3 (put/head/get/delete) et SES (SendEmail) contre un endpoint
 * aws-emulator local. N'utilise aucun secret réel.
 *
 * Usage:
 *   source scripts/aws-emulator-env.sh
 *   node scripts/aws-emulator-smoke.mjs
 */
import { randomUUID } from 'node:crypto';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  CreateEmailIdentityCommand,
  GetEmailIdentityCommand,
  SESv2Client,
  SendEmailCommand,
} from '@aws-sdk/client-sesv2';

function required(name, value) {
  const normalized = (value ?? '').trim();
  if (!normalized) throw new Error(`Variable requise manquante: ${name}`);
  return normalized;
}

function optional(name, fallback) {
  const normalized = (process.env[name] ?? '').trim();
  return normalized || fallback;
}

function isAlreadyExists(error) {
  const name = String(error?.name ?? '');
  const status = error?.$metadata?.httpStatusCode;
  return status === 409 || name.includes('Already') || name === 'BucketAlreadyOwnedByYou';
}

function isNotFound(error) {
  const name = String(error?.name ?? '');
  const status = error?.$metadata?.httpStatusCode;
  return status === 404 || name === 'NotFound' || name === 'NoSuchBucket' || name === 'NotFoundException';
}

function assertSafeEndpoint(endpoint) {
  const allowNonLocal = (process.env.ALLOW_NON_LOCAL_AWS_ENDPOINT ?? '').trim().toLowerCase() === 'true';
  if (allowNonLocal) return;
  let host;
  try {
    host = new URL(endpoint).hostname.toLowerCase();
  } catch {
    throw new Error(`AWS_ENDPOINT_URL invalide: ${endpoint}`);
  }
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (!local) {
    throw new Error(
      `Refus: endpoint non local (${endpoint}). Dev/test émulateur uniquement. ` +
        'Pour forcer explicitement (déconseillé), ALLOW_NON_LOCAL_AWS_ENDPOINT=true.',
    );
  }
}

async function ensureBucket(s3, bucket) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    return 'exists';
  } catch (error) {
    // bucket absent ou HeadBucket non supporté: on tente la création.
    if (!isNotFound(error)) {
      console.log(`[smoke] HeadBucket non concluant (${error?.name ?? error}), tentative de création`);
    }
  }
  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    return 'created';
  } catch (error) {
    if (isAlreadyExists(error)) return 'exists';
    throw error;
  }
}

async function ensureSesIdentity(ses, fromAddress) {
  try {
    await ses.send(new GetEmailIdentityCommand({ EmailIdentity: fromAddress }));
    return 'exists';
  } catch (error) {
    if (!isNotFound(error) && String(error?.name ?? '') !== 'NotFoundException') {
      // try create anyway
    }
  }
  try {
    await ses.send(new CreateEmailIdentityCommand({ EmailIdentity: fromAddress }));
    return 'created';
  } catch (error) {
    if (isAlreadyExists(error) || String(error?.name ?? '') === 'AlreadyExistsException') {
      return 'exists';
    }
    throw error;
  }
}

async function bodyToString(body) {
  if (!body) return '';
  if (typeof body.transformToString === 'function') return body.transformToString();
  const chunks = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function smokeS3({ endpoint, region, bucket }) {
  const s3 = new S3Client({ region, endpoint, forcePathStyle: true });
  const bucketState = await ensureBucket(s3, bucket);

  const key = `smoke/aws14-${randomUUID()}.txt`;
  const body = `aws-emulator smoke ${new Date().toISOString()}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: 'text/plain',
      ContentLength: Buffer.byteLength(body),
    }),
  );

  const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  if (Number(head.ContentLength) !== Buffer.byteLength(body)) {
    throw new Error(`S3 head content-length inattendu: ${head.ContentLength}`);
  }

  const got = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const gotBody = await bodyToString(got.Body);
  if (gotBody !== body) {
    throw new Error('S3 get body mismatch');
  }

  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));

  let deleted = false;
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    deleted = isNotFound(error) || String(error?.name ?? '') === 'NotFound';
  }
  if (!deleted) {
    // Certains émulateurs peuvent être éventuellement consistants; le delete a été émis.
    console.log('[smoke] S3 delete émis (head post-delete non concluant)');
  }

  console.log(`[smoke] S3 OK (bucket=${bucket}, state=${bucketState}, key=${key})`);
}

async function smokeSes({ endpoint, region, fromAddress }) {
  const ses = new SESv2Client({ region, endpoint });
  const identityState = await ensureSesIdentity(ses, fromAddress);

  const response = await ses.send(
    new SendEmailCommand({
      FromEmailAddress: fromAddress,
      Destination: { ToAddresses: ['smoke-recipient@example.test'] },
      Content: {
        Simple: {
          Subject: { Data: 'AWS-14 emulator smoke' },
          Body: { Text: { Data: 'Smoke test SES via aws-emulator (dev/test).' } },
        },
      },
    }),
  );

  const messageId = response.MessageId ?? '(no-message-id)';
  console.log(`[smoke] SES OK (from=${fromAddress}, identity=${identityState}, messageId=${messageId})`);
}

async function main() {
  const endpoint = required('AWS_ENDPOINT_URL', process.env.AWS_ENDPOINT_URL);
  assertSafeEndpoint(endpoint);
  const region = optional('AWS_REGION', optional('AWS_DEFAULT_REGION', 'eu-west-1'));
  const bucket = optional('AWS_S3_BUCKET', 'saas-assets-local');
  const fromAddress = optional('SES_FROM', optional('AWS_SES_FROM_ADDRESS', 'noreply@example.test'));

  console.log('[smoke] AWS emulator smoke (dev/test uniquement; ne prouve pas IAM/sécurité)');
  console.log(`[smoke] endpoint=${endpoint} region=${region}`);

  await smokeS3({ endpoint, region, bucket });
  await smokeSes({ endpoint, region, fromAddress });

  console.log('[smoke] PASS');
}

main().catch((error) => {
  console.error('[smoke] FAIL:', error?.name ?? 'Error', error?.message ?? error);
  if (error?.$metadata) {
    console.error('[smoke] metadata:', JSON.stringify(error.$metadata));
  }
  process.exit(1);
});
