#!/usr/bin/env node
/**
 * Bootstrap des ressources minimales sur l'émulateur AWS local (aws-emulator).
 *
 * - Crée le bucket S3 (idempotent)
 * - Crée/vérifie l'identité SES (idempotent)
 * - N'inclut PAS de SQS (décision AWS-6 : BullMQ/Redis conservé)
 *
 * Usage:
 *   source scripts/aws-emulator-env.sh
 *   node scripts/aws-emulator-bootstrap.mjs
 *
 * Prérequis: émulateur aws-emulator en cours d'exécution, dépendances npm installées.
 */
import {
  CreateBucketCommand,
  HeadBucketCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  CreateEmailIdentityCommand,
  GetEmailIdentityCommand,
  SESv2Client,
} from '@aws-sdk/client-sesv2';

function required(name, value) {
  const normalized = (value ?? '').trim();
  if (!normalized) {
    throw new Error(`Variable requise manquante: ${name}`);
  }
  return normalized;
}

function optional(name, fallback) {
  const normalized = (process.env[name] ?? '').trim();
  return normalized || fallback;
}

function isAlreadyExists(error) {
  const name = String(error?.name ?? '');
  const code = String(error?.Code ?? error?.code ?? '');
  const status = error?.$metadata?.httpStatusCode;
  return (
    status === 409 ||
    name.includes('AlreadyExists') ||
    name.includes('BucketAlreadyOwnedByYou') ||
    code.includes('AlreadyExists') ||
    code.includes('BucketAlreadyOwnedByYou')
  );
}

function isNotFound(error) {
  const name = String(error?.name ?? '');
  const status = error?.$metadata?.httpStatusCode;
  return status === 404 || name === 'NotFound' || name === 'NoSuchBucket';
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
    console.log(`[bootstrap] S3 bucket déjà présent: ${bucket}`);
    return;
  } catch (error) {
    if (!isNotFound(error)) {
      // Certains émulateurs ne supportent pas HeadBucket comme attendu; on tente CreateBucket.
      console.log(`[bootstrap] HeadBucket non concluant (${error?.name ?? error}), tentative de création`);
    }
  }

  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    console.log(`[bootstrap] S3 bucket créé: ${bucket}`);
  } catch (error) {
    if (isAlreadyExists(error)) {
      console.log(`[bootstrap] S3 bucket déjà existant: ${bucket}`);
      return;
    }
    throw error;
  }
}

async function ensureSesIdentity(ses, fromAddress) {
  try {
    const existing = await ses.send(
      new GetEmailIdentityCommand({ EmailIdentity: fromAddress }),
    );
    if (existing) {
      console.log(`[bootstrap] Identité SES déjà présente: ${fromAddress}`);
      return;
    }
  } catch (error) {
    // NotFoundException attendu si l'identité n'existe pas encore.
    const name = String(error?.name ?? '');
    if (name !== 'NotFoundException' && name !== 'NotFound') {
      console.log(`[bootstrap] GetEmailIdentity non concluant (${name}), tentative de création`);
    }
  }

  try {
    await ses.send(new CreateEmailIdentityCommand({ EmailIdentity: fromAddress }));
    console.log(`[bootstrap] Identité SES créée: ${fromAddress}`);
  } catch (error) {
    if (isAlreadyExists(error) || String(error?.name ?? '') === 'AlreadyExistsException') {
      console.log(`[bootstrap] Identité SES déjà existante: ${fromAddress}`);
      return;
    }
    throw error;
  }
}

async function main() {
  const endpoint = required('AWS_ENDPOINT_URL', process.env.AWS_ENDPOINT_URL);
  assertSafeEndpoint(endpoint);
  const region = optional('AWS_REGION', optional('AWS_DEFAULT_REGION', 'eu-west-1'));
  const bucket = optional('AWS_S3_BUCKET', 'saas-assets-local');
  const fromAddress = optional('SES_FROM', optional('AWS_SES_FROM_ADDRESS', 'noreply@example.test'));

  console.log('[bootstrap] Cible émulateur AWS (dev/test uniquement)');
  console.log(`[bootstrap] endpoint=${endpoint}`);
  console.log(`[bootstrap] region=${region}`);
  console.log(`[bootstrap] bucket=${bucket}`);
  console.log(`[bootstrap] sesFrom=${fromAddress}`);

  const s3 = new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
  });
  const ses = new SESv2Client({
    region,
    endpoint,
  });

  await ensureBucket(s3, bucket);
  await ensureSesIdentity(ses, fromAddress);

  console.log('[bootstrap] OK');
}

main().catch((error) => {
  console.error('[bootstrap] Échec:', error?.name ?? 'Error', error?.message ?? error);
  if (error?.$metadata) {
    console.error('[bootstrap] metadata:', JSON.stringify(error.$metadata));
  }
  process.exit(1);
});
