# Cheat Sheet — Reprise de session rapide

> Coller cette section au début de chaque nouvelle session pour retrouver le contexte instantanément.

---

## Commandes rapides

```bash
# Démarrage local (automatisé via plugin opencode + commande manuelle)
docker compose up -d postgres mongo redis   # Infra locale
source scripts/aws-emulator-env.sh            # Émulateur AWS local (dev/test)
npm run dev                                   # API + Web en parallèle

# Les serveurs démarrent automatiquement à chaque nouvelle session opencode
# via le plugin .opencode/plugins/start-dev-servers.ts (API V2 : Plugin.define +
# ctx.event.subscribe({ types: ["session.created"] }) + cleanup AbortController).
# Fallback manuel : commande /start-services.
# Ports : API → 3001, Web → 3000

# Validation
npm run lint              # ESLint (API + Web)
npm run typecheck         # TypeScript strict
npm test                  # Tests unitaires (Jest API + Vitest Web)
npm run test:e2e          # Tests e2e API (nécessite Docker)
npm run build             # Build production

# API seule
cd apps/api && npm test
cd apps/api && npm run test:e2e

# Web seule
cd apps/web && npm test

# RAG local (Phase 1, outil de dev — hors plateforme SaaS)
docker compose up -d rag-postgres          # PostgreSQL + pgvector sur 127.0.0.1:5433
ollama pull bge-m3                         # Embeddings locaux (1024 dims)
npm run rag:sync                           # Indexation incrémentale (idempotente)
npm run rag:status                         # État de l'index + fichiers ignorés
npm run rag:search -- "TenantGuard"        # Recherche hybride FTS + pgvector (RRF)
npm run rag:eval                           # 15 questions (nécessite rag-postgres + Ollama)
npm run rag:eval -- --provider deterministic  # Pipeline seul (index mémoire, sans DB/Ollama)
npm run rag:rebuild                        # Reconstruction contrôlée (changement modèle/dims)
```

---

## Structure du projet

```
├── apps/
│   ├── api/                          # Backend NestJS
│   │   └── src/
│   │       ├── core/                 # DOMAINE (aucune dépendance framework)
│   │       │   ├── domain/           #   Entités (Tenant, User, Project, Invoice, Subscription, Workflow, OutboxEntry) + domain-event.ts
│   │       │   ├── application/      #   Use cases + ports (interfaces)
│   │       │   │   ├── use-cases/    #     Un use case = une responsabilité
│   │       │   │   └── ports/        #     Interfaces (USER_REPOSITORY, TRANSACTION_MANAGER, etc.)
│   │       │   └── errors/           #   DomainError, NotFoundError, etc.
│   │       ├── infra/                # ADAPTATEURS (dépendances framework)
│   │       │   ├── persistence/      #   TypeORM (PostgreSQL), Mongoose (MongoDB), transaction
│   │       │   ├── outbox/           #   OutboxRelayProcessor (fan-out events + n8n)
│   │       │   ├── correlation/      #   CorrelationContext (ALS) — ID de corrélation distribué
│   │       │   ├── workers/          #   WorkerModule (audit + email en process dédié)
│   │       │   ├── cache/            #   Redis, OAuth exchange, refresh tokens
│   │       │   ├── queue/            #   BullMQ (audit, email, events, billing, n8n, outbox)
│   │       │   ├── auth/             #   JWT strategy, OAuth2 client
│   │       │   ├── n8n/              #   HttpN8nGateway + webhook guard (SSRF-safe)
│   │       │   ├── payment/          #   Stripe adapter
│   │       │   ├── storage/          #   S3ObjectStorage (presign, clés tenant/projet)
│   │       │   └── email/            #   SmtpEmailSender + LoggerEmailSender
│   │       ├── modules/              # COMPOSITION ROOT (câblage NestJS)
│   │       │   ├── auth/             #   Controller + Module + DTOs
│   │       │   ├── tenants/
│   │       │   ├── users/
│   │       │   ├── projects/
│   │       │   ├── billing/          #   Invoices, Subscriptions, webhook Stripe
│   │       │   ├── analytics/        #   tenant/overview/activity/trends
│   │       │   ├── n8n/              #   Workflows + webhook callback
│   │       │   ├── monitoring/       #   Métriques Prometheus
│   │       │   └── health/
│   │       ├── common/               # Transversal (guards, filters, decorators)
│   │       └── config/               # Configuration + validation env
│   │
│   └── web/                          # Frontend Next.js
│       └── src/
│           ├── app/                  # Pages App Router
│           │   ├── api/              #   BFF route handlers
│           │   ├── dashboard/        #   Page dashboard
│           │   ├── members/          #   Page membres
│           │   └── projects/         #   Page projets
│           └── lib/                  # Utilities (api, auth, members, projects)
│
├── packages/
│   ├── shared/                       # @saas/shared (constantes, types, QUEUES)
│   ├── shared-auth/                  # @saas/shared-auth (JWT validation, isolation tenant, 100% framework-free)
│   ├── rag/                          # @saas/rag (RAG local : domaine/application/infra/CLI, hors OpenCode)
│   └── config/                       # @saas/config (tsconfig, eslint partagés)
│
├── infra/                            # Terraform + Helm
│   ├── terraform/
│   └── helm/
│
└── .opencode/                        # Configuration agents IA
    ├── context.md                    # Contexte global
    ├── rules/                        # Règles (architecture, coding, security, conventions)
    ├── contexts/                     # Contextes détaillés (project, tech-stack)
    ├── docs/                         # Documentation (architecture)
    ├── harness.md                    # Validation
    └── TASKS.md                      # Suivi des tâches
```

---

## Règles d'or (résumé)

1. **Clean Architecture** : `core/` ne dépend JAMAIS de l'infra (pas de Nest, TypeORM, Mongoose, Redis)
2. **Multi-tenant** : `tenantId` propagé partout (header → guard → controller → use case → repository)
3. **Secrets** : uniquement en env vars, `.env` jamais commité
4. **SOLID** : un module = une responsabilité, dépendre des abstractions (ports)
5. **Tests** : unit + e2e pour chaque feature
6. **Frontières modules** : aucun import entre `src/modules/*` → communication via ports du `core/`

---

## Rich Domain Model (DDD tactique) — en bref

Patron détaillé : `rules/conventions.md` §11 ; guide actionnable : `.opencode/skills/rich-domain-model/SKILL.md`. Entités migrées : `Workflow`,
`OutboxEntry`, `Invoice`, `Subscription`, `User`, `Project`, `Tenant`
(immuable : `save(entity)` insert-only, pas de `version`/événement),
`SearchDocument` (search, document enrichi : VOs `SearchResourceType`/`SearchQuery`, `isNewerThan`, sans événement/versioning).

| Point | Règle |
|-------|-------|
| Agrégat | `extends AggregateRoot` (`core/domain/aggregate-root.ts`), **constructeur privé** |
| Réhydratation | `static create()` — **aucun** événement, `id?`/`version` tolérants |
| Création métier | factory `register()`/`open()`/`subscribe()` — **seule** à émettre l'événement de création |
| Transitions | méthodes d'entité **idempotentes** (no-op si état inchangé, pas de bump `updatedAt`) |
| Invariants | `DomainError` à code stable (`INVOICE.INVALID`, `USER.CONFLICT`…), RBAC dans l'entité |
| Invariants multi-entités | **Domain Service** pur (ex. `UserRolePolicy` ≥ 1 owner/tenant, `TenantResolver` anti-fusion), le use case charge les faits |
| Repository | `save(entity): Promise<Entity>` — insert si `version===0`, sinon `UPDATE WHERE {id, tenantId, version}` + `version+1`, `affected===0` → `ConflictError` |
| Use case | charger (tenant-scoped) → muter via l'agrégat → `save` → `publishRecordedEvents(instanceMutée)` **dans** `runInTransaction` → audit BullMQ **hors** transaction |
| Réponses HTTP | **projetées** (`toUserResponseDto`, `toProjectResponseDto`…) : jamais `version`/`domainEvents` (`updatedAt` seulement s'il fait déjà partie du contrat public, ex. `Project`) |

> `core/` reste **framework-free** : aucun import NestJS/TypeORM/Mongoose/BullMQ.

---

## Stockage objet (AWS-3) — en bref

- Port `ObjectStorage` (`OBJECT_STORAGE`) : `put/get/delete/head/presignPut/presignGet`.
- Clés **construites serveur** : `tenants/<tenantId>/projects/<projectId>/<attachmentId>` ; adaptateur `S3ObjectStorage` (`infra/storage/`), rejet fail-closed cross-tenant/projet avant tout appel S3.
- Presign PUT : TTL **300 s max**, `Content-Type`/`Content-Length` signés, checksum SHA-256 obligatoire, SSE AES256, 25 MiB max, nom de fichier assaini, `attachmentId` serveur obligatoire.
- Flux AWS-4a/4b : DB `PENDING` (`ProjectAttachment`) → `presignPut` → PUT navigateur (CORS bucket) ou BFF → `head` → `ACTIVE` ; orphelins supprimés via `delete`/cleanup.
- Pièces jointes (AWS-4a/4b) : `Create/List/Delete/Confirm/CleanupExpiredProjectAttachment` + `PROJECT_ATTACHMENT_REPOSITORY` (repo tenant+projet, conflit optimiste, `listPendingOlderThan`), migration `1700000000013-AddProjectAttachments`.
- Routes (AWS-4b) : `POST/GET /projects/:projectId/attachments`, `POST .../:attachmentId/confirm`, `DELETE .../:attachmentId` — JWT+Tenant+RBAC (delete owner/admin), `objectKey` jamais exposé ; BFF `apps/web/src/app/api/projects/[id]/attachments/**`.

---

## Nommage rapide

| Élément | Convention | Exemple |
|---------|------------|---------|
| Fichiers | `kebab-case.ts` | `auth.controller.ts` |
| Variables/fonctions | `camelCase` | `fetchCurrentUser()` |
| Classes/types | `PascalCase` | `AuthService`, `MeResponse` |
| Constantes | `UPPER_SNAKE_CASE` | `EMAIL_SENDER`, `QUEUES` |
| Routes API | `/api/v1/<plural-kebab>` | `/api/v1/users/:id/invite` |
| Tables BDD | `snake_case plural` | `users`, `tenants` |

---

## Variables d'environnement

| Variable | Défaut | Description |
|----------|--------|-------------|
| `NODE_ENV` | `development` | Environnement |
| `PORT` | `3001` | Port API |
| `POSTGRES_HOST` | `localhost` | Host PostgreSQL |
| `POSTGRES_PORT` | `5432` | Port PostgreSQL |
| `POSTGRES_USER` | `saas` | User PostgreSQL |
| `POSTGRES_PASSWORD` | `saas` | Password PostgreSQL |
| `POSTGRES_DB` | `saas` | Database PostgreSQL |
| `MONGO_URI` | `mongodb://localhost:27017/saas` | URI MongoDB |
| `REDIS_HOST` | `localhost` | Host Redis |
| `REDIS_PORT` | `6379` | Port Redis |
| `JWT_SECRET` | *(requis, ≥16 chars)* | Secret JWT |
| `JWT_EXPIRES_IN` | `15m` | Durée access token |
| `REFRESH_TOKEN_EXPIRES_IN` | `7d` | Durée refresh token |
| `OAUTH_CLIENT_ID` | *(optionnel)* | Client ID OAuth2 |
| `OAUTH_CLIENT_SECRET` | *(optionnel)* | Client Secret OAuth2 |
| `OAUTH_AUTHORIZATION_URL` | *(optionnel)* | URL autorisation OAuth2 |
| `OAUTH_TOKEN_URL` | *(optionnel)* | URL token OAuth2 |
| `OAUTH_USERINFO_URL` | *(optionnel)* | URL profil utilisateur |
| `OAUTH_REDIRECT_URI` | *(optionnel)* | Callback URL |
| `WEB_APP_URL` | `http://localhost:3000` | URL frontend |
| `EMAIL_PROVIDER` | *(absent = fallback dev/test)* | `ses` \| `smtp` \| `logger` (prod/staging : `ses` obligatoire) |
| `SES_FROM` | *(vide)* | Expéditeur SES vérifié (obligatoire si `ses` / en prod-staging) |
| `SES_CONFIGURATION_SET` | *(vide)* | Configuration set SES (bounces/complaints) |
| `SMTP_HOST` | *(vide = stub logger)* | Host SMTP (fallback dev/test) |
| `SMTP_PORT` | `587` | Port SMTP |
| `SMTP_SECURE` | `false` | SSL/TLS |
| `SMTP_USER` | *(vide)* | User SMTP |
| `SMTP_PASS` | *(vide)* | Password SMTP |
| `SMTP_FROM` | `noreply@saas.local` | Adresse expéditeur SMTP |
| `THROTTLE_ENABLED` | `true` | Rate limiting on/off |
| `THROTTLE_TTL_SECONDS` | `60` | Fenêtre rate limit |
| `THROTTLE_LIMIT` | `100` | Max requêtes/fenêtre |
| `TRUST_PROXY` | *(non défini)* | Proxy Express |
| `STRIPE_WEBHOOK_SECRET` | *(vide)* | HMAC webhook Stripe |
| `N8N_BASE_URL` | *(vide)* | Base URL n8n (self-hosted) |
| `N8N_WEBHOOK_SECRET` | *(vide)* | Secret webhook n8n |
| `OUTBOX_BATCH_SIZE` | `50` | Taille batch relay outbox |
| `OUTBOX_POLL_INTERVAL_MS` | `5000` | Intervalle poll relay |
| `OUTBOX_MAX_ATTEMPTS` | `5` | Max tentatives avant dead-letter |
| `AWS_REGION` | `eu-west-1` | Région AWS effective |
| `AWS_USE_EMULATOR` | `false` | Émulateur local (interdit prod/staging) |
| `AWS_ENDPOINT_URL` | *(non défini)* | Endpoint custom HTTPS (interdit prod/staging) |
| `AWS_S3_BUCKET` | *(vide)* | Bucket S3 applicatif (AWS-3) |
| `AWS_SES_FROM_ADDRESS` | *(vide)* | Expéditeur SES (AWS-5) |
| `AWS_SQS_QUEUE_URL_PREFIX` | *(vide)* | Préfixe SQS (AWS-6, si activé) |

---

## Packages partagés

| Package | Nom npm | Usage |
|---------|---------|-------|
| `packages/shared` | `@saas/shared` | Constantes (`QUEUES`, `REDIS_KEYS`), types et config AWS plateforme |
| `packages/shared-auth` | `@saas/shared-auth` | Validation JWT + isolation tenant (framework-free) |
| `packages/config` | `@saas/config` | tsconfig + ESLint partagés |

---

## Serveurs et ports

| Service | Port local |
|---------|-----------|
| API NestJS | 3001 |
| Web Next.js | 3000 |
| PostgreSQL | 5432 |
| MongoDB | 27017 |
| Redis | 6379 |

---

## Fichiers clés à connaître

| Fichier | Rôle |
|---------|------|
| `apps/api/src/app.module.ts` | Root module NestJS (imports tous les modules) |
| `apps/api/src/config/configuration.ts` | Toutes les configs (database, redis, jwt, oauth, email, throttle, outbox) |
| `apps/api/src/config/env.validation.ts` | Validation des variables d'environnement |
| `apps/api/src/common/filters/http-exception.filter.ts` | Traduit DomainError → HTTP |
| `apps/api/src/infra/queue/queue.module.ts` | Câblage BullMQ + EmailSender |
| `apps/api/src/core/application/ports/transaction-manager.ts` | Port `TransactionManager` (atomicité outbox) |
| `apps/api/src/infra/persistence/typeorm/transaction-context.ts` | `TransactionContextStorage` (AsyncLocalStorage / manager ambiant) |
| `apps/api/src/infra/outbox/outbox-relay.processor.ts` | Relay outbox (queue `outbox`, `FOR UPDATE SKIP LOCKED`, fan-out) |
| `apps/api/src/core/domain/domain-event.ts` | Catalogue `DOMAIN_EVENT_TYPES` (5 événements) |
| `apps/api/src/core/domain/outbox-entry.entity.ts` | Entité `OutboxEntry` (PostgreSQL) |
| `apps/api/src/core/domain/aggregate-root.ts` | Socle DDD (`record`/`pullDomainEvents`) — Rich Domain Model |
| `.opencode/rules/conventions.md` §11 | Patron d'entité riche (comportements, invariants, `save(entity)`, exemples avant/après) |
| `apps/api/src/core/application/ports/correlation-context.ts` | Port `CorrelationContext` (framework-free) — ID de corrélation distribué |
| `apps/api/src/infra/correlation/correlation.module.ts` | Module global de corrélation (ALS) |
| `apps/api/src/infra/workers/worker.module.ts` | `WorkerModule` — consume audit + email en process dédié |
| `apps/api/src/worker.ts` | Bootstrap worker (npm run start:worker, sans HTTP) |
| `apps/web/src/lib/api.ts` | Client API (apiFetch, ApiError, fetchCurrentUser) |
| `apps/web/src/lib/api-config.ts` | URL API centralisée (`apiBaseUrl`/`apiUrl` depuis `@saas/shared`) |
| `apps/web/src/lib/route-handler.ts` | Mapping d'erreur BFF DRY (`handleApiError` pour tous les route handlers) |
| `apps/web/src/lib/auth.ts` | Noms des cookies |
| `.opencode/docs/adr-rag-knowledge-index.md` | ADR RAG local Phase 1 (DB isolée, `bge-m3`, cosine exacte, RRF, gouvernance modèle/dimensions) |
| `.opencode/tests/scenarios/rag-retrieval.md` | Scénarios reproductibles du RAG local (ingestion, recherche, éval, garde-fous) |
| `packages/rag/src/domain/document-policy.ts` | Politique unique d'inclusion/exclusion (`git ls-files`, secret scanner) |
| `.opencode/context.md`, `.opencode/contexts/*.md`, `.opencode/docs/architecture.md` | Vue d'ensemble de l'architecture (à lire en début de session) |
| `.opencode/TASKS.md` | Suivi des tâches |
| `AGENTS.md` | Règles de collaboration agents |
