# SaaS Multi-Tenant

Monorepo **SaaS multi-tenant** : plateforme où chaque organisation (tenant) possède
ses utilisateurs, données, projets et paramètres, isolés des autres tenants.
Construit en **Clean Architecture** avec NestJS (backend), Next.js (frontend) et
une infrastructure AWS automatisée (Terraform + Helm + GitLab CI).

## Caractéristiques

- **Multi-tenant** : isolation stricte par `tenantId` (toutes les couches : header → guards → repositories)
- **Authentification** : OAuth2 (Authorization Code) + JWT, rotation des refresh tokens (opaque, one-time, SHA-256)
- **RBAC** : rôles `owner` / `admin` / `member`, appliqués par `RolesGuard` + `@Roles()`
- **Facturation** : Invoices + Subscriptions, webhook Stripe (`StripeWebhookGuard` HMAC signature, rawBody)
- **Analytics** : métriques tenant / vue de plateforme / activité / tendances (SQL + aggregation MongoDB)
- **Workflow automation (n8n)** : entité Workflow, use cases create/list/trigger/toggle, webhook fail-closed, validateur SSRF
- **Email** : envoi SMTP (nodemailer) avec fallback logger en dev
- **Audit** : journalisation des actions via BullMQ → MongoDB
- **Événements domaine** : `user.registered`, `project.created`, `invoice.created`, `invoice.paid`, `subscription.created` via BullMQ
- **Rate limiting** : garde global `@nestjs/throttler` (tracking IP, kill-switch, quotas stricts sur auth publique)
- **Monitoring** : métriques Prometheus (prom-client) + dashboards Grafana
- **Logging structuré** : Pino (nestjs-pino), correlation IDs, PII masking
- **Clean Architecture** : séparation stricte core / infra / composition

## Stack technique

| Couche | Technologie |
|--------|-------------|
| Frontend | Next.js 15 (App Router), React 19, TypeScript |
| Backend | NestJS 11, TypeScript, Swagger |
| Base relationnelle | PostgreSQL 16 (TypeORM, migrations versionnées) |
| Base documentaire | MongoDB 7 (Mongoose) |
| Cache / Files | Redis 7 (BullMQ : audit, email, events, billing, n8n) |
| Auth | OAuth2 + JWT (passport-jwt), logique partagée dans `@saas/shared-auth` |
| Payments | Stripe (SDK official, webhook HMAC) |
| Monitoring | prom-client + Grafana |
| Logging | Pino (nestjs-pino) |
| Workflow automation | n8n (self-hosted sur EKS) |
| Infra | AWS (Terraform) + Helm + GitLab CI |
| Tests API | Jest + supertest |
| Tests Web | Vitest + jsdom + @testing-library |

## Prérequis

- Node.js >= 22
- npm >= 10
- Docker Compose (PostgreSQL, MongoDB, Redis — et optionnellement Prometheus/Grafana pour le monitoring)

## Démarrage rapide

```bash
# 1. Installer les dépendances
npm install

# 2. Démarrer les services locaux
npm run start:services            # équivaut à : docker compose up -d --wait postgres mongo redis

# 3. Copier les fichiers d'environnement
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# 4. Construire les packages partagés puis démarrer l'application
npm run dev
```

> `npm run start` enchaîne automatiquement le démarrage des services Docker,
> la construction des packages partagés (`@saas/shared`, `@saas/shared-auth`)
> et le `dev` en parallèle.

L'API est accessible sur `http://localhost:3001` (Swagger sur `http://localhost:3001/api/docs`)
et le frontend sur `http://localhost:3000`.

### Configuration minimale

- `JWT_SECRET` : clé de signature (>= 16 caractères, différente par environnement)
- `POSTGRES_*` / `MONGO_URI` / `REDIS_HOST` / `REDIS_PORT` : raccordement aux services
- `OAUTH_*` : identifiants du fournisseur OAuth2 (GitHub par défaut)
- Optionnels : `SMTP_HOST` (email réel), `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` (facturation),
  `TRUST_PROXY` (derrière proxy/ALB), `LOG_LEVEL` / `LOG_FORMAT` (logging)

## Structure du projet

```
├── apps/
│   ├── api/                        # Backend NestJS (@saas/api)
│   │   └── src/
│   │       ├── core/
│   │       │   ├── domain/         # Entités métier (tenant, user, project, invoice,
│   │       │   │                   #   subscription, workflow) — aucune dépendance framework
│   │       │   ├── application/
│   │       │   │   ├── ports/      # Interfaces (repositories, gateways, services)
│   │       │   │   └── use-cases/  # Logique métier (26 use cases)
│   │       │   └── errors/         # DomainError + erreurs métier typées
│   │       ├── infra/              # Adaptateurs : auth, persistence (TypeORM/Mongoose),
│   │       │                       #   queue (BullMQ), cache, email, payment, analytics,
│   │       │                       #   metrics, n8n, logger
│   │       ├── modules/            # Composition root : auth, tenants, users, projects,
│   │       │                       #   billing, analytics, n8n (REST + webhook), health, monitoring
│   │       └── common/             # Transversal : guards (JwtAuthGuard, TenantGuard,
│   │                               #   RolesGuard), filters, interceptors, middleware, utils
│   │
│   └── web/                        # Frontend Next.js (@saas/web)
│       └── src/
│           ├── app/                # Pages App Router + BFF route handlers (api/auth, api/members, api/projects)
│           └── lib/                # Clients API (api, auth, members, projects)
│
├── packages/
│   ├── shared/                     # (@saas/shared) Constantes (QUEUES, REDIS_KEYS) et types partagés
│   ├── shared-auth/                # (@saas/shared-auth) Validation JWT + assertTenantAccess (framework-free)
│   └── config/                     # (@saas/config) tsconfig + ESLint partagés
│
├── infra/
│   ├── terraform/                  # Infra AWS (VPC, EKS, RDS, DocumentDB, ElastiCache, ECR, S3)
│   └── helm/                       # Charts de déploiement
│
└── docs/
    └── adr/                        # Architecture Decision Records (001–005)
```

## Architecture

Le projet suit une **Clean Architecture** en couches, le sens des dépendances
pointant toujours vers le centre (`core/`).

```
core/     → Domaine + application — aucune dépendance framework
infra/    → Adaptateurs (TypeORM, Mongoose, Redis, BullMQ, Stripe, n8n, prom-client)
modules/  → Composition root NestJS (controllers, DTOs, câblage des providers)
common/   → Transversal (guards, filters, interceptors, middleware)
```

### Règles clés

1. Le `core/` ne dépend **jamais** de NestJS, TypeORM, Mongoose, BullMQ, cache-manager
   ni d'aucun framework — uniquement des interfaces (ports).
2. La communication inter-modules passe par les **ports** du `core/application`.
3. **Frontières de modules** : aucun import direct entre `src/modules/*` — règle
   appliquée par ESLint (`no-restricted-imports`, modules détectés dynamiquement
   dans `apps/api/eslint.config.mjs`).
4. Chaque use case a **une seule responsabilité** (principe SOLID) ; dépendre de
   l'abstraction via `@Inject(SYMBOL)`, pas des classes concrètes.
5. Le `tenantId` est **propagé partout** (header `x-tenant-id` → TenantGuard → controller → repository).
6. Les entités de persistance (`TypeOrm*Entity`, schémas Mongoose) restent dans
   `infra/` et sont converties en entités du domaine (`toDomain()`).

### Événements domaine

- Port `DomainEventPublisher` (`core/application/ports/domain-event-publisher.ts`) + catalogue typé.
- Publication vers la file BullMQ `events` (`QUEUES.EVENTS`), processor stub qui
  journalise type/tenantId/occurredAt sans exposer le payload.
- Types : `user.registered`, `project.created`, `invoice.created`, `invoice.paid`,
  `subscription.created` — chaque événement porte obligatoirement un `tenantId` et
  un payload minimal non sensible.
- Sémantique : publication après persistance réussie (best-effort, pattern outbox à prévoir).

### Package `@saas/shared-auth` (framework-free)

Logique d'authentification réutilisable par de futurs services, 100 % sans dépendance
NestJS/passport/jsonwebtoken :

- `validateAccessTokenPayload(payload)` : validation des claims JWT (`sub` + `tenantId` requis).
- `assertTenantAccess(userTenantId, requestTenantId)` : la règle d'isolation inter-tenants en un point unique.
- Erreurs typées (`InvalidAccessTokenPayloadError`, `TenantMismatchError`) traduites en HTTP par les adaptateurs.

## Modules & endpoints API

Préfixe global `/api/v1`. Les routes protégées portent `JwtAuthGuard` (JWT) et `TenantGuard`
(isolation tenant) ; le RBAC ajoute `RolesGuard` + `@Roles()`.

| Module | Endpoints | Guards / RBAC |
|--------|-----------|---------------|
| **auth** | `GET /auth/login`, `GET /auth/oauth/callback`, `POST /auth/exchange`, `POST /auth/refresh`, `POST /auth/logout` | Public (rate limit strict, 10 req/min/IP) |
| **tenants** | `POST /tenants`, `GET /tenants/:id` | JWT (+ TenantGuard sur GET) |
| **users** | `GET /users/me`, `GET /users`, `PATCH /users/:id`, `DELETE /users/:id`, `POST /users/:id/invite` | JWT + TenantGuard |
| **projects** | `POST /projects`, `GET /projects`, `GET /projects/:id`, `PATCH /projects/:id`, `DELETE /projects/:id` | JWT + TenantGuard |
| **billing** | `POST /billing/invoices`, `GET /billing/invoices`, `GET /billing/invoices/:id` | JWT + TenantGuard |
| | `POST /billing/webhooks/stripe` | StripeWebhookGuard (HMAC, rawBody) |
| **analytics** | `GET /analytics/tenant`, `GET /analytics/activity`, `GET /analytics/trends` | JWT + TenantGuard |
| | `GET /analytics/overview` | JWT + TenantGuard + RolesGuard (`owner`/`admin`) |
| **n8n** | `POST /n8n/workflows`, `GET /n8n/workflows`, `POST /n8n/workflows/:id/trigger`, `PATCH /n8n/workflows/:id/toggle` | JWT + TenantGuard + RolesGuard (`owner`/`admin`) |
| | `POST /n8n/webhooks/n8n` | N8nWebhookGuard (fail-closed, rate limit) |
| **health** | `GET /health` | Public (SkipThrottle — probes LB/K8s) |
| **monitoring** | `GET /metrics` | Prometheus (SkipThrottle) |

## Commandes

| Commande | Description |
|----------|-------------|
| `npm run start` | Démarre les services Docker + build des packages partagés + API + Web |
| `npm run start:services` | Démarre uniquement les services locaux (postgres, mongo, redis) |
| `npm run dev` | Démarre API + Web en parallèle (concurrently) |
| `npm run lint` | ESLint sur tous les workspaces (shared-auth, api, web) |
| `npm run typecheck` | Vérification TypeScript (shared-auth, api, web) |
| `npm test` | Tests unitaires (Jest API + Jest shared-auth) |
| `npm run test:e2e` | Tests e2e API (nécessite Docker) |
| `npm run build` | Build production (shared → shared-auth → api → web) |

### Sous-projets

```bash
# API seule (@saas/api)
cd apps/api && npm test
cd apps/api && npm run test:e2e
cd apps/api && npm run test:watch

# Migrations TypeORM
cd apps/api && npm run migration:generate
cd apps/api && npm run migration:run
cd apps/api && npm run migration:revert
cd apps/api && npm run migration:show

# Web seule (@saas/web)
cd apps/web && npm test
cd apps/web && npm run test:watch

# Package shared-auth (@saas/shared-auth)
cd packages/shared-auth && npm test
```

## Tests

### Backend (API)

- **Unitaires** : `apps/api/src/**/*.spec.ts` (Jest + ts-jest)
- **E2E** : `apps/api/test/*.e2e-spec.ts` (Jest + supertest)

### Package shared-auth

- **Unitaires** : `packages/shared-auth/src/**/*.spec.ts` (Jest)

### Frontend (Web)

- **Unitaires** : `apps/web/src/**/*.spec.ts` / `*.spec.tsx` (Vitest + jsdom + @testing-library/react)

### Statistiques

_Statistiques re-vérifiées par comptage statique du code le 2026-08-30._

| Composant | Nombre |
|-----------|--------|
| Use Cases | 26 |
| Ports (interfaces) | 17 ports DI (+ 1 type de réponse `AuthResult`) — cf. symboles `DOMAIN_EVENT_PUBLISHER`, `ANALYTICS_SERVICE`, `N8N_GATEWAY`, `WORKFLOW_REPOSITORY`, `METRICS_COLLECTOR` |
| Controllers | 10 (auth, tenants, users, projects, billing, health, analytics, n8n, n8n-webhook, monitoring) |
| Domain Entities | 6 (Tenant, User, Project, Invoice, Subscription, Workflow) |
| Files BullMQ | 5 (audit, email, events, billing, n8n) |
| Tests unitaires API | 63 suites / 299 tests |
| Tests unitaires Web | 13 suites / 75 tests |
| Tests e2e | 11 suites / 90+ tests |
| Frontend Pages | 6 (/, /login, /callback, /dashboard, /members, /projects) + `layout.tsx` |
| API Route Handlers (BFF) | 6 (auth/exchange, auth/refresh, members/[id], members/[id]/invite, projects, projects/[id]) |

### Validation

Avant chaque merge, valider :
```bash
npm run lint && npm run typecheck && npm test && npm run test:e2e
```

## Sécurité

- **Secrets** : jamais commités — variables d'environnement uniquement (`.env` ignoré par git,
  seul `.env.example` est versionné). `JWT_SECRET` >= 16 caractères, validé au bootstrap.
- **Authentification** : JWT court (`JWT_EXPIRES_IN`), refresh tokens opaques avec rotation one-time
  (hash SHA-256 en Redis, revocables).
- **Multi-tenant** : repositories filtrent systématiquement par `tenantId`
  (`findById` → `where: { id, tenantId }`) ; `TenantGuard` + `assertTenantAccess` vérifient
  que le `tenantId` de la requête correspond au JWT.
- **RBAC** : rôles `owner`/`admin`/`member` ; portée `owner`/`admin` sur les endpoints sensibles
  (analytics overview, n8n, users).
- **Rate limiting** : garde global `@nestjs/throttler` (tracking IP v1, kill-switch `THROTTLE_ENABLED`,
  `TRUST_PROXY` calibré selon la topologie des proxies pour éviter le spoofing `X-Forwarded-For`) ;
  quotas stricts (10 req/min) sur les routes auth publiques.
- **Webhooks** : signature HMAC Stripe (rawBody requis) ; webhook n8n fail-closed en production
  avec comparaison constant-time.
- **SSRF** : validateur `isSafeWebhookUrl` sur les URLs de webhook n8n.
- **PII masking** : `maskEmail` sur les logs (masquage des données d'identification).
- **Entrées** : validation stricte (`ValidationPipe` whitelist + DTOs bornés), pas de SQL concaténé
  (APIs TypeORM paramétrées), whitelist des tables en analytics.
- **Infra** : VPC privé (bases non exposées sur Internet), secrets K8s via
  AWS Secrets Manager / EKS Secrets Store CSI, S3 privé chiffré (AES-256/SSE).

## Contribution

Merci de lire les documents suivants avant toute contribution :

- **`AGENTS.md`** — règles d'or du monorepo.
- **`.opencode/TASKS.md`** — suivi des tâches (à lire en début de session : « Lis TASKS.md et continue là où on en était »).
- **`.opencode/rules/`** — architecture, standards de code, sécurité, conventions.

### Processus d'orchestration

Le développement est orchestré par des agents opencode selon un flux
**codegen → reviewer → tester** :

1. **codegen** implémente les features, respecte les règles et ajoute les tests.
2. **reviewer** vérifie la conformité (architecture, SOLID, multi-tenant, sécurité) et peut refuser.
3. **tester** exécute la validation complète et signale tout échec.

Avant tout merge, la validation complète doit passer :
```bash
npm run lint && npm run typecheck && npm test && npm run test:e2e
```

### Conventions

- **Clean Architecture** : le `core/` ne dépend jamais de l'infra ; communication inter-modules
  uniquement via les ports (ESLint `no-restricted-imports`).
- **Multi-tenant** : propager systématiquement le `tenantId` dans les repositories.
- **Tests** : chaque feature est accompagnée de tests unitaires (use case nominal + erreur)
  et e2e ; ajouter le scénario dans `.opencode/tests/scenarios/`.
- **Langue** : documentation et agents en **français** ; code (identifiants, commentaires) en **anglais**.
- **Secrets** : uniquement en variables d'environnement, jamais commités.
- **Commits** : format `<type>(<scope>): <description>` (voir `.opencode/rules/conventions.md`).

## Décisions d'architecture

Les décisions clés sont documentées dans `docs/adr/` :

- [ADR-001](docs/adr/001-clean-architecture.md) : Architecture en couches (Clean Architecture)
- [ADR-002](docs/adr/002-refresh-token-opaque.md) : Tokens de refresh opaques
- [ADR-003](docs/adr/003-nodemailer-smtp.md) : nodemailer comme client SMTP
- [ADR-004](docs/adr/004-monolith-modulaire.md) : Monolithe modulaire vs microservices
- [ADR-005](docs/adr/005-vitest-frontend.md) : Vitest pour les tests frontend

## Feuille de route — microservices

La stratégie retenue (ADR-004) est un **monolithe modulaire d'abord** :
le code est organisé en modules avec frontières strictes, et l'extraction en
microservices (« strangler ») ne sera faite que si un **driver réel** apparaît
(équipes multiples, scaling divergent, déploiements indépendants).

- **Phase 0 (terminée)** : frontières ESLint `no-restricted-imports`, package
  `shared-auth` extrait, événements domaine (message-driven).
- **Phase 1 (conditionnelle)** : extraction des workers (audit, email), Service
  Facturation comme nouveau bounded context, API Gateway, observabilité distribuée
  (correlation IDs propagés dans BullMQ + tracing inter-services).

## Dépannage / FAQ

- **`ECONNREFUSED` vers PostgreSQL/Mongo/Redis** : les services locaux ne tournent pas.
  Lancer `npm run start:services` ou `docker compose up -d postgres mongo redis`.
- **Tests e2e qui échouent** : les tests e2e requièrent les services Docker (Postgres, Mongo, Redis).
- **`JWT_SECRET` trop court / identique entre environnements** : erreur au bootstrap — définir
  une clé d'au moins 16 caractères, propre à l'environnement.
- **Erreur de build `TS2307` sur `@saas/shared` / `@saas/shared-auth`** : reconstruire les packages
  partagés avant l'API : `npm run build` (commande racine).
- **Ports occupés** : l'API écoute sur `3001`, le web sur `3000`. Si un port est déjà utilisé,
  ajuster les variables d'environnement correspondantes.
- **Rate limiting inattendu (429)** : en local derrière un proxy, régler `TRUST_PROXY`
  correctement (sinon tous les clients partagent le même bucket IP).
- **Webhook Stripe rejeté (signature)** : vérifier `STRIPE_WEBHOOK_SECRET` et que le body parser
  est configuré avec `rawBody` (config dans `main.ts`).

## License

Propriétaire — Tous droits réservés.
