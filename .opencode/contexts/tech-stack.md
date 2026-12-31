# Stack technique

## Monorepo

- **npm workspaces** : `apps/*` et `packages/*`.
- `packages/shared` (@saas/shared) : constantes et types partagés entre
  frontend et backend.
- `packages/shared-auth` (@saas/shared-auth) : validation des claims JWT et
  règle d'isolation tenant, 100 % framework-free (réutilisable par de futurs
  services).
- `packages/config` (@saas/config) : tsconfig et config ESLint partagés.
- `packages/rag` (@saas/rag) : index de connaissances **local de développement**,
  framework-free et indépendant d'OpenCode — ingestion Markdown, embeddings
  `bge-m3` via Ollama local, recherche hybride FTS + pgvector, évaluation.

## Frontend — `apps/web`

- **Next.js 15** (App Router), **React 19**, TypeScript strict.
- Authentification : cookie `access_token` (httpOnly), redirection OAuth2.
- Tests : **Vitest** + jsdom + @testing-library/react.
- Build : `next build`.

## Backend — `apps/api`

- **NestJS 11**, TypeScript, Swagger.
- **Clean Architecture** : `core/` (domain + application + errors),
  `infra/` (adaptateurs), `modules/` (composition root), `common/`.
- **PostgreSQL** via TypeORM (tenants, users, projects, invoices,
  subscriptions, workflows, outbox).
- **MongoDB/DocumentDB** via Mongoose (audit logs).
- **Redis** : cache (`@nestjs/cache-manager` + Keyv/`@keyv/redis`) et files
  (BullMQ : `audit`, `email`, `events`, `billing`, `n8n`, `outbox`).
- **Auth** : OAuth2 Authorization Code + JWT (`passport-jwt`) ; refresh token
  rotation (opaque, SHA-256, one-time) ; logique de validation partagée dans
  `packages/shared-auth`.
- **Email** : provider `EMAIL_PROVIDER=ses|smtp|logger` — `SesEmailSender`
  (SESv2, AWS SDK v3, credentials IRSA/chaîne SDK) / `SmtpEmailSender`
  (nodemailer) / `LoggerEmailSender`. Fallback dev/test (`SMTP_HOST`→smtp sinon
  logger) ; **prod/staging : `EMAIL_PROVIDER=ses` + `SES_FROM` requis** (fail-fast
  API + worker). Factory partagée `QueueModule`/`WorkerModule`.
- **Outbox transactionnel** : `OutboxEntry` PostgreSQL + `OutboxRelayProcessor`
  (queue `outbox`, `FOR UPDATE SKIP LOCKED`, dead-letter) → fan-out `events` +
  `n8n`. Atomicité entité + outbox via le port `TransactionManager`
  (AsyncLocalStorage, repos TypeORM résolvent l'`EntityManager` ambiant).
- **Observabilité distribuée** : port `CorrelationContext` (core/,
  framework-free) + implémentation ALS dans `infra/correlation/`
  (`AsyncLocalStorageCorrelationContext`, `CorrelationModule` global).
  Le correlation ID (header `x-correlation-id`) est propagé dans les jobs
  BullMQ (audit, email, events, n8n), persiste dans la table `outbox`
  (colonne `correlationId`), et est reseedé par le relay et les processors.
- **Événements domaine** : `core/domain/domain-event.ts` — `user.registered`,
  `project.created`, `invoice.created`, `invoice.paid`, `subscription.created`.
- **Analytics** : port `AnalyticsService` + adapter SQL + agrégation MongoDB,
  `/overview` réservé aux administrateurs plateforme (`PlatformAdminGuard` +
  allowlist `PLATFORM_ADMIN_EMAILS`, SEC-4).
- **n8n** : entité `Workflow` + processor BullMQ (queue `n8n`) + webhook
  (guard fail-closed, SSRF-safe).
- **Monitoring** : `MetricsCollector` + Prometheus (BULLMQ, HTTP, business,
  health).
- **Rate limiting** : garde global `@nestjs/throttler` (IP, kill-switch
  `THROTTLE_ENABLED`, `TRUST_PROXY` pour les proxies).
- **Logging structuré** : Pino + correlation IDs (`x-correlation-id`), PII
  masking (voir « Observabilité distribuée » ci-dessus pour la propagation
  dans BullMQ).
- **Workers en process séparé** : `WorkerModule` (`infra/workers/`) + bootstrap
  `worker.ts` (`npm run start:worker`) consommant uniquement les files `audit`
  et `email` ; flag `WORKERS_ENABLED` (défaut true = dans l'API HTTP, false =
  process dédié) ; helpers DRY (config Redis + factory `EMAIL_SENDER`
  partagés avec `QueueModule`).
- Préfixe API : `/api/v1` ; Swagger sur `/api/docs`.

## Persistance & concepts clés

- **Migrations TypeORM versionnées** (`synchronize: false`) : initial, billing,
  n8n workflows, outbox, index performance, outbox correlationId —
  exécutables via `npm run migration:run`.
- **Pagination curseur** (keyset `(createdAt,id)`) sur users/projects/invoices/
  workflows via `core/application/ports/pagination.ts` + codec base64url.
- **Multi-tenant** : `tenantId` propagé (JWT, header `x-tenant-id`,
  `TenantGuard`, filtrage `where: { id, tenantId }` dans tous les repos).
- **Configuration AWS** (AWS-1) : helper framework-free
  `packages/shared/src/config/aws.ts` (`AWS_DEFAULT_REGION='eu-west-1'`,
  endpoint HTTPS-only, fallback émulateur `https://127.0.0.1:9297`) ;
  namespace `aws.*` (`buildAwsConfig` API / `buildSearchAwsConfig` search)
  chargé dans les ConfigModule app + worker = **source d'autorité** des valeurs
  effectives (région, endpoint résolu, `s3.forcePathStyle`) ; guards
  `assertAwsConfigSafeInStrictEnv` sur les 4 bootstraps — émulateur/endpoint
  override refusés en production/staging. Credentials via chaîne SDK/IRSA
  (aucune clé en dur). Émulateur local : `source scripts/aws-emulator-env.sh`.
- **Stockage objet** (AWS-3) : port `ObjectStorage` (`OBJECT_STORAGE`,
  `core/application/ports/object-storage.ts`) + helper domaine
  `core/domain/object-storage-key.ts` (clés `tenants/<tenantId>/projects/<projectId>/<attachmentId>`,
  rejet hors scope) ; adaptateur `S3ObjectStorage` (`infra/storage/`) avec
  presign PUT/GET TTL 300 s max, `Content-Type`/`Content-Length` signés,
  checksum SHA-256, SSE AES256, 25 MiB max, metadata bornée. Dépendance
  `@aws-sdk/s3-request-presigner`. Flux PENDING→ACTIVE et routes HTTP livrés
  en AWS-4a/4b.
- **Pièces jointes projet** (AWS-4a/4b) : `ProjectAttachment` (PENDING/ACTIVE),
  port `PROJECT_ATTACHMENT_REPOSITORY` (save optimiste tenant+projet, list/delete
  scopés, `listPendingOlderThan`), use cases `Create/List/Delete/Confirm/CleanupExpired` ;
  migration `project_attachments` (index tenant + composite tenant/projet).
  `presignPut` exige `attachmentId` serveur. API `ProjectAttachmentsController`
  (`/projects/:projectId/attachments`, JWT+Tenant+RBAC) + BFF Next.js
  (`lib/project-attachments.ts`).

## RAG local — `packages/rag` (Phase 1)

- **Outil de développement local**, hors plateforme SaaS : base dédiée `rag-postgres`
  (`pgvector/pgvector:pg16`, `127.0.0.1:5433`, volume persistant `rag-postgres-data`),
  schéma `rag` autonome — aucune modification de RDS, Terraform, migrations métier ou `apps/search`.
- **Configuration unique** : `.env` racine (interpolé par Docker Compose **et** chargé
  par le CLI via `process.loadEnvFile`) ; `process.env` prioritaire ; aucun secret commité.
- **Embeddings** : `BAAI/bge-m3` (1024 dims) via Ollama local `/api/embed` (`fetch` natif,
  zéro SDK) par défaut ; `intfloat/multilingual-e5-base` (768 dims, préfixes `query: `/`passage: `)
  alternative documentée ; aucun provider externe sans activation explicite.
- **Gouvernance modèle/dimensions** : `rag_index_meta` + `embedding_model`/`embedding_dimensions`
  par chunk ; tout mismatch déclenche `EmbeddingModelMismatchError` demandant `rag:rebuild`
  (TRUNCATE + `ALTER COLUMN embedding TYPE vector($dims)`), jamais de mélange de vecteurs.
- **Recherche** : FTS `simple` + GIN + `websearch_to_tsquery`, cosine `<=>` **exacte sans HNSW**,
  fusion RRF, filtres métadonnées, `topK` et seuils configurables, retour `[]` si non pertinent,
  provenance complète sur chaque hit.
- **Sécurité** : politique unique `document-policy.ts` ancrée sur `git ls-files` (60 fichiers
  `.opencode/docs|rules|workflows|tests/scenarios|skills/*/SKILL.md|commands` ; exclusion de
  `TASKS.md`, `session-state.md`, `context.md`, `contexts/*`, `harness.md`, `cheatsheet.md`,
  `agents/*`, `entretien.md`, code source) ; `SecretScanner` fail-closed avant embedding
  (vrais secrets bloqués, placeholders/mentions documentaires/identifiants techniques tolérés).
- **CLI** : `npm run rag:sync|index|status|rebuild|search|eval` ; `rag:eval -- --provider deterministic`
  utilise un index éphémère en mémoire **sans Ollama ni PostgreSQL** (validation pipeline/provenance
  uniquement ; calibration réelle avec `bge-m3` + `rag-postgres` en Phase 2).

## Infra (production)

- **AWS** via Terraform : VPC, EKS, RDS PostgreSQL, DocumentDB, ElastiCache
  Redis, S3, ECR.
- **Helm** : déploiement des applications sur EKS.
- **GitLab CI** : pipeline d'intégration et de déploiement.

## Outillage

- Node.js >= 22, npm >= 10.
- Plugin OpenCode local `.opencode/plugins/start-dev-servers.ts` (API V2,
  `@opencode/plugin@2.6.4`) : démarre la stack à chaque `session.created` via
  `Plugin.define` + `ctx.event.subscribe`, cleanup `AbortController` et garde
  anti-concurrence. Vérification statique : `node scripts/check-opencode-plugin-v2.mjs`.
- Docker Compose local : postgres 16, mongo 7, redis 7.
- AWS Emulator local (dev/test) : `source scripts/aws-emulator-env.sh`
  (endpoint `https://127.0.0.1:9297`, CA, credentials, unset des clés statiques).
- GitLab : `.gitlab-ci.yml`.
