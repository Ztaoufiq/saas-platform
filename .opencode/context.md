# Contexte global du projet

## Mission

Construire une plateforme **SaaS multi-tenant** en Clean Architecture :

- **Frontend** : Next.js (App Router, TypeScript) dans `apps/web`.
- **Backend** : NestJS (TypeScript) dans `apps/api`, organisé en `core/` (domaine),
  `infra/` (adaptateurs) et `modules/` (composition root NestJS). Migration progressive
  vers un **Rich Domain Model** (DDD tactique) : `AggregateRoot`, entités riches
  avec comportements + invariants, pattern `save(entity)`, versionnement optimiste
  tenant‑scoped (`Workflow`, `OutboxEntry`, `Invoice`, `Subscription`, `User`).
- **Service de recherche** : workspace `apps/search` (NestJS) — indexeur
  Elasticsearch (prod : OpenSearch AWS), consomme la file BullMQ `search`
  (fan-out outbox best-effort) ; l'indexeur n'est jamais pointé par le trafic
  HTTP d'écriture.
- **Base de données** : PostgreSQL (TypeORM) pour les données relationnelles
  (tenants, utilisateurs) et MongoDB/DocumentDB (Mongoose) pour les documents
  (logs d'audit, événements).
- **Cache / files** : Redis (BullMQ pour les files, cache manager pour le cache).
- **Authentification** : OAuth2 (Authorization Code) + JWT.
- **CI/CD** : GitLab CI. **Infra** : Terraform (AWS : EKS, RDS, DocumentDB,
  ElastiCache, S3, ECR) + Helm.

## Principes d'or (AGENTS.md)

1. **Clean Architecture** : `core/` ne dépend jamais de l'infra.
2. **Multi-tenant** : propager systématiquement le `tenantId` (header
   `x-tenant-id`, repositories, guards).
3. **Secrets** : uniquement en variables d'environnement, jamais commités.
4. **SOLID** : un module = une responsabilité, dépendre des abstractions (ports).
5. **Tests** : unit + e2e pour chaque feature.

## État actuel (2026-12-10)

- Monorepo npm workspaces (`apps/*`, `packages/*`) avec `packages/shared`
  (constantes, types), `packages/shared-auth` (validation JWT + isolation
  tenant, framework-free) et `packages/config` (tsconfig/eslint partagés).
- **Architecture** : Clean Architecture NestJS — `core/` (domain/application/
  errors), `infra/` (adaptateurs), `modules/` (composition root), `common/`.
  `core/` ne dépend jamais de l'infra ; communication inter-modules uniquement
  via les ports du `core/` (règle ESLint `no-restricted-imports`).

### Domaines & modules livrés
- **Auth** (`auth`) : OAuth2 Authorization Code + JWT ; **refresh token
  rotation** (opaque, SHA-256, one-time via Redis) ; logique de validation
  partagée dans `packages/shared-auth`. **Résolution de tenant anti-fusion /
  anti-squatting** : colonne `tenants.emailDomain` (nullable, index unique
  partiel `WHERE emailDomain IS NOT NULL`) ; `ResolveTenantUseCase` rejoint
  par domaine d'abord, par slug uniquement si domaines identiques non vides,
  sinon crée au slug suffixé (`-2`, `-3`, …) ; course 23505 relue par domaine ;
  profil sans email → `emailDomain null` (jamais de fusion de comptes anonymes).
  **Anti login-CSRF** : `state` OAuth persisté (port `OAuthStateStore`, Redis,
  TTL 10 min) + cookie httpOnly `oauth_state` au login ; `oauth/callback`
  vérifie state → cookie → consommation one-time avant tout échange de code
  (400 sinon).
- **Tenants** (`tenants`) : création, résolution par `id`/`slug` (slug unique).
  **Entité immuable** `Tenant` (identity-like, aucun événement/`version`) +
  **VO** `EmailDomain` (`fromNullable` permissif trim+lowercase, `create` strict)
  et **Domain Service** `TenantResolver` (domaine-first, join slug strictement
  intra-domaine, anonymes jamais fusionnés, suffixe borné à 20, gestion race
  `23505` via `ConflictError.cause`) ; port `save(entity)` **insert-only**.
- **Users** (`users`) : register/list/update role (RBAC owner/admin/member)/
  remove/invite. **Agrégat riche** `User extends AggregateRoot` : `register()`
  émet `user.registered` ; RBAC porté par l'entité
  (`assertCanChangeRoleBy`/`assertCanBeRemovedBy`/`assertCanBeInvitedBy`,
  `changeRoleBy` idempotent) ; **Domain Service** `UserRolePolicy` pour
  l'invariant **≥ 1 owner par tenant** ; port `save(entity)` optimiste
  `USER.CONFLICT` + `countOwnersByTenant` ; réponses **projetées**
  (`toUserResponseDto`, jamais `version`/`updatedAt`/`domainEvents`).
- **Projects** (`projects`) : CRUD, slug unique par tenant, audit. **Agrégat
  riche** `Project extends AggregateRoot` : `open()` émet `project.created`
  (payload `{ projectId, name, slug }`), transitions idempotentes
  `rename`/`changeSlug`/`updateDescription` ; port `save(entity)` optimiste
  `PROJECT.CONFLICT` (unicité de slug préservée via mapping `23505`) ; réponses
  **projetées** (`toProjectResponseDto`, `updatedAt` conservé, jamais
  `version`/`domainEvents`).
- **Facturation** (`billing`) : agrégats riches `Invoice`/`Subscription`
  (`extends AggregateRoot`) — `register`/`markPaid`/`markFailed`/`cancel` et
  `subscribe`/`activate`/`markPastDue`/`markIncomplete`/`cancel` portent les
  invariants (`INVOICE.INVALID`, `SUBSCRIPTION.INVALID`), l'idempotence et
  l'émission d'événements ; repositories `save(entity)` avec versionnement
  optimiste tenant‑scoped (`INVOICE.CONFLICT`/`SUBSCRIPTION.CONFLICT`) ;
  `findByStripeId` **non** tenant‑scopé (contrat webhook). Webhook Stripe
  (`StripeWebhookGuard` HMAC). Contrat partitionné dans `packages/shared`
  (`types/billing.ts`, `types/billing-events.ts`) — source de vérité unique des
  enums/types/événements, ré-exportée par `core/domain`. Le webhook est un
  producteur d'événements outbox complet (`invoice.created/paid/failed`,
  `subscription.created/updated/deleted`, atomiques dans `runInTransaction`,
  flush via `publishRecordedEvents` depuis l'instance mutée) ; gestion
  subscriptions réelle via `POST /billing/subscriptions`
  (`CreateSubscriptionUseCase`). Réponses **projetées** (jamais `version`/
  `domainEvents`), `SubscriptionNotFoundError` → 404.
- **Analytics** (`analytics`) : 4 endpoints (tenant metrics, platform overview
  avec RBAC owner/admin, activity, trends) — SQL + agrégation MongoDB audit.
- **n8n** (`n8n`) : workflows d'automatisation configurés par tenant,
  déclenchés par les événements domaine via la file `n8n`, webhook callback
  (guard fail-closed, SSRF-safe).
- **Monitoring** (`monitoring`) : métriques Prometheus (`MetricsCollector`).
- **Search** (`apps/search`) : workspace dédié (Clean Architecture) — domaine
  `SearchDocument` enrichi (VOs `SearchResourceType`/`SearchQuery`, `isNewerThan`,
  `resourceKey` stable, tenantId racine), ports (`SearchIndexRepository`,
  `SearchQueryRepository`, `SearchEnricher`, `SearchDedupStore`,
  `SearchSourceRepository`, `MetricsCollector`, `CorrelationContext`),
  4 use cases (index/search/reconcile/delete). Adapters : Elasticsearch (index + query, `term: { tenantId }`
  obligatoire), enricheur PostgreSQL read-only (rôle `search_reader`), dédup
  MongoDB (`search_processed_events`), 2 entrypoints (`main.ts` REST avec
  `GET /search`, `POST /search/reindex`, `DELETE /search/resources`,
  `GET /metrics` ; `worker.ts` consommateur) ; réconciliation périodique
  (`search.reconcile` via `upsertJobScheduler`). Auth locale via
  `@saas/shared-auth` (`validateAccessTokenPayload` + `assertTenantAccess`).

### Événementiel (outbox transactionnel — pattern clé)
- 8 files **BullMQ** : `audit`, `email`, `events`, `billing`, `n8n`, `outbox`
  (API) + `search`, `search.reconcile` (service de recherche).
- **Pattern Transactional Outbox** : les use cases écrivent l'`OutboxEntry`
  en PostgreSQL EN MÊME TEMPS que l'entité métier (atomicité totale via le
  port `TransactionManager` + propagation du manager ambiant). Un relay
  (`OutboxRelayProcessor` sur queue `outbox`, `FOR UPDATE SKIP LOCKED`,
  dead-letter à `maxAttempts`) fan-out vers `events` + `n8n` + `search`
  (best-effort ; `events` reste la file canonique du mark `PROCESSED`).
- Événements domaine (`core/domain/domain-event.ts`) : `user.registered`,
  `project.created`, `invoice.created`, `invoice.paid`, `subscription.created`.
- L'audit (BullMQ) et les effets de bord asynchrones restent HORS transaction.

### Persistance & infra
- **PostgreSQL** (TypeORM, `synchronize:false`, migrations versionnées +
  index performance) : tenants, users, projects, invoices, subscriptions,
  workflows, **outbox**. Rôle lecture seule `search_reader` : **provisionné par
  Terraform** en production/staging (RDS non-CREATEROLE) — secret SM +
  `random_password`, grants via provider `cyrilgdn/postgresql` (gated
  `manage_search_reader_role`) ; la migration
  `1700000000007-CreateSearchReaderRole` ne fait qu'un skip explicite en
  prod/staging et conserve le provisioning dev/test. RDS prod-ready (Multi-AZ,
  PITR/backups, deletion protection/final snapshot, `rds.force_ssl=1`,
  parameter group) ; connexions app/search TLS+pool configurables (SSL off par
  défaut en dev local, `rejectUnauthorized` par défaut).
- **MongoDB/DocumentDB** (Mongoose) : audit logs ; dédup des événements indexés
  (`search_processed_events`, côté search). Connexion compatible DocumentDB
  (helper `mongo-options` API/search) : TLS + CA bundle (chemin fichier),
  `retryWrites=false` par défaut, `replicaSet/readPreference/directConnection`
  configurables ; défauts dev locaux préservés (TLS off). Terraform DocumentDB
  prod-ready (>=2 instances, parameter group `tls=enabled`, deletion protection,
  PITR/backups, secret SM ; `MONGO_TLS_CA_PATH` à fournir au déploiement).
- **Redis** : cache (cache-manager + Keyv), files BullMQ, refresh tokens,
  échange one-time OAuth2. **Prod ElastiCache** (AWS-10) via Terraform
  `aws_elasticache_replication_group` (cluster mode off, `num_cache_clusters`
  >= 2, multi-AZ + automatic failover, transit + at-rest encryption, AUTH token
  `random_password` `special=false` stocké dans Secrets Manager `<name>/redis`)
  ; secret expose `REDIS_*` + URI `rediss://`, `REDIS_TLS_CA_PATH` à monter par
  la plateforme (absent du secret) ; alarmes CloudWatch (auth failures,
  rejected connections, curr connections). Config applicative : helpers
  framework-free `redis-options` (API `apps/api/src/config/`, search
  `apps/search/src/config/`) — défauts dev `redis://localhost:6379` sans
  TLS/AUTH, `REDIS_URL` parsé sans fuite du token, précédence variables
  explicites, TLS/CA (path gagne), **`maxRetriesPerRequest:null` forcé pour
  BullMQ** vs fini pour cache/health ; mapping ioredis + node-redis
  (`socket.tls`, AUTH séparée) câblé `redis-cache.module`/`health.module`/
  `bull*-root-options`.
- **Elasticsearch** (service search) : moteur d'index/recherche ; local
  `elasticsearch:8` single-node via `docker-compose` (port 9200 loopback, démarré
  explicitement) ; **prod OpenSearch AWS** en VPC privé via Terraform
  (`infra/terraform/opensearch.tf` : `aws_opensearch_domain` sous-réseaux privés
  + SG EKS-only, **data nodes multi-AZ (défaut 3) + dedicated masters**,
  snapshots, chiffrement au repos, node-to-node, `domain_endpoint_options`
  HTTPS/TLS-1.2, **FGAC activé** ; **deletion protection** `prevent_destroy=true` ;
  secrets SM admin (`<name>/opensearch-admin`) + **applicatif least privilege**
  `<name>/opensearch`, bootstrap `scripts/opensearch-bootstrap.sh`). Adaptateur
  search : TLS/CA (`ELASTICSEARCH_TLS_CA_PATH`), index template
  `<index>_template`, ISM optionnel (`ELASTICSEARCH_ISM_ENABLED`), isolation
  tenant imposée (`term: { tenantId }`). Le service HTTP search écoute sur le
  port **3003** (Grafana occupe 3002).
- **Déploiement search** : chart Helm `infra/helm/search/` (calqué sur `api`) —
  2 Deployments `search-api` (HTTP 3003, probes `/api/v1/metrics`) et
  `search-worker` (aucun HTTP), Service (`component: api`), HPA, ingress
  optionnel, Secrets Store CSI (`search-secrets`) ; image
  `saas-monorepo-search` (Dockerfile `docker/search/`, image commune — worker
  via `command`) construite par le stage CI `docker` (`.gitlab-ci.yml`,
  `ECR_REPOSITORY_SEARCH`).
- **IRSA / secrets K8s (AWS-7)** : `infra/terraform/irsa.tf` — rôles IAM par
  service account (OIDC EKS existant) pour `api` et `search` (SA partagé
  search-api/worker), policies least-privilege (Secrets Manager ARNs scopés,
  S3 assets préfixe `tenants/`, SES send réutilisé) ; hooks optionnels
  désactivés (CloudWatch AWS-12, SQS AWS-6). Charts Helm API/search :
  `serviceAccount.annotations` (role-arn), `secretsStore`/CSI
  `SecretProviderClass` + `secretObjects`→Secret K8s + `envFrom` optionnel
  (`enabled:false` par défaut, aucun secret en clair).
- **Email** : provider sélectionnable `EMAIL_PROVIDER=ses|smtp|logger`
  (`SesEmailSender` SESv2 via `AwsModule`/`AWS_SES_CLIENT`, `SmtpEmailSender`
  nodemailer, `LoggerEmailSender`) ; fallback dev/test conservé (`SMTP_HOST` →
  smtp, sinon logger). **Prod/staging : `EMAIL_PROVIDER=ses` + `SES_FROM`
  obligatoires** (fail-fast au bootstrap API + worker) ; `ses` explicite sans
  `SES_FROM` refusé aussi en dev/test. Config set SES optionnel
  (`SES_CONFIGURATION_SET`), logs PII masqués, erreurs `AwsServiceError`.
- **Rate limiting** : garde global `@nestjs/throttler` (IP, kill-switch
  `THROTTLE_ENABLED`, `TRUST_PROXY`).
- **Logging structuré** : Pino + correlation IDs (`x-correlation-id`), PII
  masking.
- **Observabilité distribuée** : correlation IDs propagés dans les messages
  BullMQ (ports `CorrelationContext` core/ framework-free + implémentation
  ALS dans `infra/correlation/`), source de vérité durable dans la table
  `outbox` (colonne `correlationId`) reseedée par le relay et les workers.
- **Observabilité AWS (AWS-12, cible prod CloudWatch, ADR-AWS-03)** :
  `infra/terraform/observability.tf` — log groups `/{name}/{api,search,web,worker}`
  (rétention bornée, KMS optionnel), SNS alerting (+ email optionnel), alarmes
  (ALB 5xx/p95 gated, BullMQ `app_bullmq_queue_depth` EMF par queue, RDS
  CPU/connexions, ElastiCache EngineCPU), dashboard, addon EKS
  `amazon-cloudwatch-observability` gated (défaut false) + IRSA dédié. API :
  dual-emit EMF optionnel (`CLOUDWATCH_EMF_ENABLED`, défaut false, ctor/DI
  inchangé) + `BullMqQueueDepthMonitor` best-effort (15 s,
  `waiting+active+delayed`, files audit/email/events/n8n/outbox/search).
  `/api/v1/metrics` Prometheus reste le contrat applicatif ; Prom/Grafana local
  uniquement. Runbook `.opencode/docs/aws-12-observability-runbook.md`.
- **Workers consommables en process séparé** : `WorkerModule` (`infra/workers/`)
  + bootstrap `worker.ts` (`npm run start:worker`) consommant uniquement les
  files `audit` et `email` ; flag `WORKERS_ENABLED` (défaut true = dans l'API
  HTTP, false = process dédié) ; helpers DRY (config Redis + factory
  `EMAIL_SENDER` partagées avec `QueueModule`).
- **Validation** : DTOs class-validator (whitelist), `ValidationPipe` global,
  filtrage multi-tenant dans tous les repositories.
- **Configuration AWS plateforme** (AWS-1) : helper framework-free
  `packages/shared/src/config/aws.ts` (`AWS_DEFAULT_REGION='eu-west-1'`,
  `resolveAwsEndpointUrl` fallback émulateur `https://127.0.0.1:9297`,
  `assertAwsPlatformSafeInStrictEnv`) ; namespace `aws.*`
  (`buildAwsConfig`/`buildSearchAwsConfig`) chargé dans API **et** search
  (app + worker) comme **source d'autorité** des valeurs effectives ;
  guards `assertAwsConfigSafeInStrictEnv` sur les **4 bootstraps** —
  `AWS_USE_EMULATOR=true` ou tout `AWS_ENDPOINT_URL` refusés en
  production/staging, endpoint **HTTPS uniquement** partout. Credentials via
  chaîne SDK/IRSA (aucune clé en dur) ; script projet
  `scripts/aws-emulator-env.sh` (source-able) pour l'émulateur local
  (endpoint, CA `AWS_CA_BUNDLE`/`NODE_EXTRA_CA_CERTS`, credentials/config,
  `AWS_EC2_METADATA_DISABLED`, `AWS_DISABLE_HOST_PREFIX_INJECTION`, unset des
  clés statiques).
- **Socle AWS SDK** (AWS-2) : `apps/api/src/infra/aws/` — `AwsModule`
  (non global, composition root `AppModule`) expose `AWS_S3_CLIENT` /
  `AWS_SES_CLIENT` (S3+SESv2, `@aws-sdk` v3) construits depuis `aws.*`
  (endpoint conditionnel, `forcePathStyle` S3, **aucune credential statique**,
  CA émulateur via env process) ; erreurs typées `AwsClientConfigurationError`
  / `AwsServiceError` (`isRetryableAwsError`). Aucun port core, pas de logique
  métier dans `core/`.
- **Stockage objet** (AWS-3) : port framework-free `ObjectStorage`
  (`OBJECT_STORAGE`) `put/get/delete/head/presignPut/presignGet` ; clés
  strictement tenant/projet `tenants/<tenantId>/projects/<projectId>/<attachmentId>`
  construites côté serveur, rejet fail-closed de toute clé hors scope avant
  appel S3 ; presign PUT/GET TTL 300 s max, `Content-Type`/`Content-Length`
  signés, checksum SHA-256 obligatoire à l'upload, SSE AES256, limite 25 MiB,
  metadata bornée. Adaptateur `S3ObjectStorage` (`infra/storage/`) + module
  câblé dans `AppModule` ; flux PENDING→ACTIVE et nettoyage des orphelins
  documentés pour AWS-4a/4b. Les routes HTTP sont livrées par AWS-4b.
- **Pièces jointes projet** (AWS-4a/4b) : agrégat `ProjectAttachment`
  (`PENDING|ACTIVE`, `objectKey` serveur, `activate()` idempotent, invariants
  `PROJECT_ATTACHMENT.INVALID`) ; port `ProjectAttachmentRepository`
  (`PROJECT_ATTACHMENT_REPOSITORY`, `save` optimiste tenant+projet, list/delete
  scopés, `listPendingOlderThan` pour le nettoyage) ; repo TypeORM + migration
  `1700000000013-AddProjectAttachments` (enum, index tenant + composite
  tenant/projet). Use cases `Create/List/Delete/Confirm/CleanupExpired` :
  vérification d'appartenance projet tenant-scopé, presign avec `attachmentId`
  serveur puis save PENDING, refus d'une URL présignée expirée, confirmation
  `head` + `PENDING→ACTIVE` idempotente (`OBJECT_MISSING`/`INTEGRITY`), cleanup
  des orphelins (S3 idempotent puis DB). API `ProjectAttachmentsController`
  (`/projects/:projectId/attachments`, `JwtAuthGuard`+`TenantGuard`+`RolesGuard`,
  create/list/confirm owner/admin/member, delete owner/admin) + BFF Next.js
  (`lib/project-attachments.ts` et route handlers `app/api/projects/[id]/attachments`).
  Réponses projetées : `objectKey`/`upload.key` jamais exposés. `PresignPutInput.attachmentId`
  obligatoire ; `MAX_OBJECT_SIZE_BYTES` dans `@saas/shared`.

### Frontend (`apps/web`)
- Next.js 15 App Router, React 19, TypeScript strict.
- Pages : login, OAuth callback, dashboard, members, projects.
- Cookie `access_token` (httpOnly) + `tenant_id` → header `x-tenant-id`.
- BFF : route handlers `apps/web/src/app/api/*` — edge naturel consolidé
  (helpers `lib/api-config.ts` `apiBaseUrl`/`apiUrl` depuis `@saas/shared`,
  `lib/route-handler.ts` `handleApiError` DRY pour tous les route handlers).

### RAG local — `packages/rag` (Phase 1, outil de développement)
- Workspace `@saas/rag` framework-free, **indépendant d'OpenCode et de la plateforme SaaS** :
  base PostgreSQL dédiée `rag-postgres` (`pgvector/pgvector:pg16`, `127.0.0.1:5433`, volume
  persistant `rag-postgres-data`), zéro modification de RDS/Terraform/migrations métier/`apps/search`.
- **Configuration unique** : `.env` racine (Compose + `process.loadEnvFile`), pas de duplication
  ni de secret commité. **Embeddings** : `BAAI/bge-m3` (1024 dims) via Ollama local par défaut,
  `intfloat/multilingual-e5-base` (768 dims) alternative documentée ; aucun provider externe.
- **Recherche hybride** : FTS `simple` + GIN, cosine `<=>` **exacte sans HNSW**, fusion RRF,
  filtres métadonnées, `topK`/seuils configurables, retour `[]` si non pertinent, provenance complète.
- **Gouvernance** : `rag_index_meta` + dimensions par chunk → `EmbeddingModelMismatchError`
  et `rag:rebuild` contrôlé, jamais de mélange de vecteurs. **Sécurité** : `document-policy.ts`
  (`git ls-files`, 60 fichiers doc/règles/scénarios/skills/commands, exclusions strictes dont
  `TASKS.md`, `context.md`, `contexts/*`, `entretien.md`, code source) + `SecretScanner` fail-closed.
- **CLI** : `rag:sync|index|status|rebuild|search|eval` ; `rag:eval -- --provider deterministic`
  valide le pipeline/provenance sans Ollama ni PostgreSQL (calibration réelle en Phase 2).
  ADR : `.opencode/docs/adr-rag-knowledge-index.md` ; scénario : `.opencode/tests/scenarios/rag-retrieval.md`.

### Tests
- **API** : 121 suites / 918 tests (Jest). **E2E** : 12 suites / 110+ tests
  (supertest, nécessite DB). **Web** : 19 fichiers / 123 tests (Vitest).
  **Search** : 41 suites / 298 tests (Jest) + 1 suite e2e.
  **RAG (`@saas/rag`)** : 18 suites / 115 tests (Jest) + 1 suite e2e / 3 tests
  (skippés sans `RAG_DATABASE_URL`). **shared-auth** : 2 suites / 12 tests.
- e2e outbox/atomicité et stack locale (Elasticsearch) écrits mais non exécutés
  (pas de Docker) → à valider en réel quand DB dispo.
