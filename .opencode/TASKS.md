# Suivi des tâches — SaaS Multi-Tenant

> Ce fichier sert de mémoire entre les sessions.  
> À chaque reprise, demander : « Lis TASKS.md et continue là où on en était »

---

## ✅ Terminé

- [x] **Monorepo** : Structure npm workspaces (apps/api, apps/web, packages/shared, packages/config)
- [x] **Docker Compose** : PostgreSQL 16, MongoDB 7, Redis 7
- [x] **Clean Architecture API** : core/domain, core/application (use cases + ports), infra/ (adapters), modules/ (composition root)
- [x] **Domaine Tenants** : Entité, create + get by ID/slug, slug unique, validation
- [x] **Domaine Users** : Entité, register, list, update role (RBAC owner/admin/member), remove, invite (email queue)
- [x] **Domaine Projects** : Entité, CRUD complet, slug unique par tenant, audit logging
- [x] **Auth OAuth2 + JWT** : Authorization Code flow, JWT issuance, one-time code exchange via Redis cache
- [x] **Multi-tenant isolation** : TenantGuard (x-tenant-id header vs JWT), tous les repos filtrent par tenantId
- [x] **Audit Logging** : BullMQ queue → processor → MongoDB persistence
- [x] **Email** : BullMQ queue → processor → LoggerEmailSender (stub)
- [x] **Cache Redis** : @nestjs/cache-manager + Keyv
- [x] **Frontend Next.js** : Login, OAuth callback, dashboard, members (role change/remove/invite), projects (create/list/delete)
- [x] **Shared Library** : Constantes (queues, Redis keys, API config) + types (TenantId, UserId, ApiResponse, Paginated)
- [x] **Tests unitaires** : 21 fichiers .spec.ts (tous les use cases + infra + guards + services)
- [x] **Tests e2e** : 6 suites (app, auth-isolation, tenants, users, projects, audit-queue)
- [x] **CI/CD** : GitLab CI (lint, test, build, docker push to ECR)
- [x] **Infrastructure** : Terraform (VPC, EKS, RDS, DocumentDB, ElastiCache, ECR, S3) + Helm charts
- [x] **Swagger** : Documentation API sur /api/docs
- [x] **Rate Limiting** : Garde global @nestjs/throttler (tracking IP v1, kill-switch `THROTTLE_ENABLED`, `TRUST_PROXY` validé, quotas stricts sur les routes auth publiques) — session du 2026-08-23
- [x] **Monitoring** : Prometheus metrics (prom-client, collectDefaultMetrics) + Grafana dashboards (12 panels : HTTP, BullMQ, business, health). Port `MetricsCollector` dans core/, adaptateur `PromClientMetricsCollector` dans infra/. Error labels bornés via `categorizeError()` (5 catégories max). Docker Compose : Prometheus + Grafana avec provisioning automatique. Health check Redis injecté via `REDIS_CLIENT` provider. Reviewer 1 refus → corrections → APPROUVÉ. Tests : 33 suites / 135 tests — session du 2026-08-25
- [x] **Module Analytics** : Port `AnalyticsService` (core/), 4 use cases (getTenantMetrics, getPlatformOverview, getTenantActivity, getTenantTrends), adapter `TypeOrmAnalyticsService` (queries SQL + aggregation MongoDB audit logs), controller 4 endpoints (`/tenant`, `/overview`, `/activity`, `/trends`), DTOs class-validator bornés (`limit` 1-100, `days` 1-365), whitelist tables SQL, gap-filling tendances temporelles. Reviewer APPROUVÉ (2 corrections : bornes query params + whitelist). 40 suites / 162 tests VERTS — session du 2026-08-26

---

## 🔧 En cours

> *Aucune tâche en cours actuellement*

---

## 📋 À faire

### Priorité Haute
- [x] **Email réel** : SmtpEmailSender (nodemailer) avec fallback LoggerEmailSender, config SMTP optionnelle, factory binding — session du 2026-08-25
- [x] **Frontend Tests** : Vitest + jsdom, 64 tests (lib api/members/projects + BFF route handlers exchange/refresh/members/projects) — session du 2026-08-25
- [x] **Refresh Token** : Rotation one-time des refresh tokens (opaque, SHA-256 hash, claims frais, BFF cookie rotation) — session du 2026-08-25

### Priorité Moyenne
- [x] **Module Facturation** : Entités Invoice/Subscription, use cases CRUD, webhook Stripe, StripeWebhookGuard (HMAC), rawBody config — session du 2026-08-25
- [x] **Rate Limiting** : Protection API contre les abus (ThrottlerModule NestJS)
- [x] **Logging structuré** : Pino (nestjs-pino) + correlation IDs (x-correlation-id), request logging interceptor, security logging (TenantGuard), PII masking (maskEmail), LOG_LEVEL/LOG_FORMAT env vars — session du 2026-08-25
- [x] **Intégration n8n** : Workflow automation self-hosté sur EKS. Ports & adapter dans core/infra, webhook REST endpoint pour déclencher les workflows, isolation multi-tenant (tenantId dans chaque workflow). Cas d'usage : audit notifications, onboarding automatique, alertes error rate, data export. Déploiement Terraform + Helm. — session du 2026-08-26

### Priorité Basse
- [x] **README.md** : Documentation complète du projet (setup, architecture, contribution) — session du 2026-08-30
- [x] **Monitoring** *(prérequis Phase 1)* : Prometheus metrics + Grafana dashboards — session du 2026-08-25
- [x] **Migration scripts** *(prérequis Phase 1)* : TypeORM migrations versionnées — session du 2026-08-25
- [x] **Performance** : Query optimization, pagination curseur, index review — session du 2026-08-30

### 🚨 Sécurité — audit du 2026-09-13 (revue orchestrateur, 6 failles)

> Audit de sécurité du système multi-tenant (revue code source réelle).
> Pipeline par tâche : codegen → reviewer → tester → committer par couche.
> Ordre recommandé : SEC-1 puis SEC-2/3, puis SEC-4/5/6.

- [ ] **SEC-1 🔴 CRITIQUE — Résolution de tenant sûre (anti-fusion / anti-squatting par slug)** :
  Le slug du tenant est dérivé du **local-part** de l'email (`auth.service.ts:45-49`) et `resolveTenant()` rejoint silencieusement le tenant existant en cas de collision → (a) fusion de tenants entre domaines différents (`john@acme.com` + `john@gmail.com` = même tenant), (b) squatting (pré-inscription avec un local-part ciblé → la victime devient `member` du tenant attaquant), (c) adhésion forcée d'un attaquant dans le tenant d'une victime.
  **Correctif préconisé** : la reprise sur collision ne doit **jamais** créer d'adhésion inter-domaine :
  - colonne nullable `emailDomain` sur `tenants` (migration + index unique partiel `(emailDomain) WHERE emailDomain IS NOT NULL`) ; backfill depuis le domaine du premier utilisateur (owner) du tenant ;
  - à l'inscription : `emailDomain` normalisé extrait de l'email ; slug candidat inchangé (dérivé du local-part) ;
  - collision de slug → rejoin **uniquement** si `existingTenant.emailDomain === emailDomain` ; sinon nouveau tenant au slug suffixé (`-2`, `-3`, …) ;
  - l'identifiant de résolution devient `(tenantId, emailDomain)` dans `AuthService` ; documenter la limite (isolation > commodité).
  **Critères** : use case + port `TenantRepository` mis à jour ; tests unitaires (2 domaines → 2 tenants ; même domaine → même tenant ; collision inter-domaines → slug suffixé et rôle jamais attribué dans le tenant étranger) ; e2e auth-isolation mis à niveau ; migration + index ; reviewer APPROUVÉ + tester VERT.
- [ ] **SEC-2 🟠 MAJEUR — Vérification du paramètre OAuth `state` (anti login-CSRF)** :
  `state = randomUUID()` est généré à `GET /auth/login` (`auth.controller.ts:64`) et transmis au provider, mais `oauthCallback()` (l.72-85) ne le lit jamais → login CSRF (la victime se retrouve connectée au compte/tenant de l'attaquant, combinable avec SEC-1 pour voler des données).
  **Correctif** : port `OAuthStateStore` (core/application/ports, framework-free : `save`/`consume`) + impl Redis one-time `infra/cache/` (TTL 10 min) ; `GET /auth/login` stocke le state avant redirect ; `oauth/callback` lit `state` de la query, le consomme une fois et rejette (400) si absent, inconnu, expiré ou rejoué — avant tout échange de code.
  **Critères** : tests unitaires (store + controller) + e2e (nominal, state absent, state invalide, replay) ; reviewer APPROUVÉ + tester VERT.
- [ ] **SEC-3 🟠 MAJEUR — `TenantGuard` fail-closed** :
  `tenant.guard.ts:25-45` retourne `true` quand `request.user` est absent → un futur controller oubliant `JwtAuthGuard` serait ouvert de fait.
  **Correctif** : après vérification du header, si `request.user` n'existe pas → `UnauthorizedException` (fail-closed). Ordre : header présent → user présent → `assertTenantAccess`.
  **Critères** : spec guard mise à jour (cas « route protégée sans utilisateur authentifié » → 401) ; e2e ; reviewer APPROUVÉ + tester VERT.
- [ ] **SEC-4 🟡 MOYEN — `/analytics/overview` réservé aux administrateurs plateforme** :
  `analytics.controller.ts:45-53` gate `/overview` par `RolesGuard` (`owner`/`admin`) qui sont des rôles **scopés tenant** → n'importe quel owner d'un tenant lit les agrégats de TOUS les tenants (revenus, volumes). **Décision produit requise** avant impl.
  **Option préconisée** : rôle plateforme **distinct** — guard `PlatformAdminGuard` + allowlist `PLATFORM_ADMIN_EMAILS` (env) validant l'email du JWT ; `/overview` passe sous ce guard ; tenant owner/admin → 403.
  **Critères** : guard dédié + tests unit/e2e (tenant owner/admin → 403 ; admin plateforme → 200) ; décision produit documentée dans le TASKS ; reviewer APPROUVÉ + tester VERT.
- [ ] **SEC-5 🟡 MOYEN — Validation du format du header `x-tenant-id`** :
  `tenant.guard.ts:15-21` accepte n'importe quelle chaîne non vide (pas de contrôle de forme, Swagger déclare pourtant « uuid »).
  **Correctif** : validation du format uuid v4 dans `TenantGuard` (rejet `BadRequestException`, header managé) + spec.
  **Critères** : tests (uuid valide → passe, format invalide → 400) ; reviewer APPROUVÉ + tester VERT.
- [ ] **SEC-6 🟡 MOYEN — Kill-switch du throttler interdit en production** :
  `main.ts:34-42` ne fait qu'un `logger.error` quand `THROTTLE_ENABLED=false` en prod → l'API démarre quand même, alors que `security.md` affirme « erreur au bootstrap » (écart doc/code).
  **Correctif** : `throw` au bootstrap si `!throttle.enabled && NODE_ENV=production` (et tous les environnements de strat, laisser les tests/dev passer) ; aligner le commentaire de `configuration.ts` ; test bootstrap.
  **Critères** : test « bootstrap en prod + kill-switch → échec » ; reviewer APPROUVÉ + tester VERT.

---

## 🗺️ Feuille de route — Microservices

> Stratégie retenue (2026-08-23) : **monolithe modulaire d'abord**, extraction
> progressive (« strangler ») uniquement si un driver réel apparaît
> (équipes multiples, scaling divergent entre modules, déploiements indépendants).
> Ne pas lancer la Phase 1 sans ces prérequis : logging structuré +
> correlation IDs, migrations versionnées, monitoring (déjà listés ci-dessus).

### Phase 0 — Monolithe « microservice-ready » (sans rien casser)

- [x] **Règle de découplage** : ESLint `no-restricted-imports` interdisant les imports directs entre `modules/*` — toute communication inter-modules passe par les ports du `core/`
- [x] **Package `shared-auth`** : extraire la vérification JWT + logique du `TenantGuard` vers `packages/shared-auth`, réutilisable par de futurs services
- [x] **Événements domaine** : publier des événements (`user.registered`, `project.created`) depuis les use cases vers les files existantes, pour habituer le code au modèle message-driven

### Phase 1 — Extraction progressive (uniquement si drivers confirmés)

- [x] **Extraction workers** : `audit.processor` et `email.processor` → entrée worker dédiée (process/service séparé consommant BullMQ), en plus du monolithe — `WorkerModule`, bootstrap `worker.ts` (`npm run start:worker`), sélection `WORKERS_ENABLED` (défaut true = dans l'API ; false = process dédié), helpers DRY (config Redis + factory EMAIL_SENDER), graceful shutdown. Reviewer APPROUVÉ, Tester VERT (bootstrap réel). 62 suites / 295 tests — session du 2026-09-02
- [x] **Service Facturation** : naître extrait plutôt que migrer — Option A progressive dans le monolithe (contrat dans `packages/shared`, webhook Stripe = producteur d'événements outbox complet, gestion subscriptions réelles). Voir journal 2026-09-02
- [x] **API Gateway** : routage central vers les services — le BFF Next.js est consolidé comme edge naturel : helpers `api-config.ts` (`apiBaseUrl`/`apiUrl` depuis `API_PREFIX`/`API_VERSION` de `@saas/shared`, normalisation des slashes) + `route-handler.ts` (`handleApiError` DRY), route handlers members/projects/exchange/refresh + page login refactorisés. Reviewer APPROUVÉ, Tester VERT. 13 suites / 75 tests web — session du 2026-09-04
- [x] **Observabilité distribuée** : correlation IDs propagés dans les messages BullMQ + tracing inter-services — port `CorrelationContext` (core/, framework-free), `AsyncLocalStorageCorrelationContext` (ALS, même pattern que `TransactionContextStorage`), `CorrelationModule` global, propagation dans les 3 adaptateurs queues (email, audit, fanout) et les 4 processors (audit, email, events, n8n), colonne `correlationId` dans outbox (migration), relay reseed ALS. Reviewer APPROUVÉ, Tester VERT. 58 suites / 272 tests — session du 2026-09-02

---

## 📊 Statistiques du projet

| Composant | Nombre |
|-----------|--------|
| Use Cases | 26 |
| Ports (interfaces) | 22 ports DI — cf. `DOMAIN_EVENT_PUBLISHER`, `ANALYTICS_SERVICE`, `N8N_GATEWAY`, `WORKFLOW_REPOSITORY`, `METRICS_COLLECTOR`, `OUTBOX_REPOSITORY`, `TRANSACTION_MANAGER`, `PAYMENT_GATEWAY`, `CORRELATION_CONTEXT` |
| Controllers | 10 (auth, tenants, users, projects, health, analytics, n8n, n8n-webhook, billing, monitoring) |
| Domain Entities | 7 (Tenant, User, Project, Invoice, Subscription, Workflow, OutboxEntry) |
| Files BullMQ | 6 (audit, email, events, billing, n8n, outbox + fan-out) |
| Tests unitaires | 63 suites / 299 tests (API) + 13 suites / 75 tests (web) |
| Tests e2e | 11 suites (dont outbox) / 90+ tests |
| Frontend Pages | 6 (/, /login, /callback, /dashboard, /members, /projects) + `layout.tsx` |
| API Route Handlers (BFF) | 6 (auth/exchange, auth/refresh, members/[id], members/[id]/invite, projects, projects/[id]) |

---

## 🔄 Journal des sessions

| Date | Résumé |
|------|--------|
| 2026-08-17 | Création du fichier TASKS.md, état initial du projet documenté |
| 2026-08-20 | Ajout intégration n8n (workflow automation) dans les tâches à faire |
| 2026-08-23 | Ajout feuille de route microservices : Phase 0 (monolithe « microservice-ready »), Phase 1 (extraction strangler conditionnelle) |
| 2026-08-23 | Phase 0 / Règle de découplage : `apps/api/eslint.config.mjs` bloque les imports inter-modules (`no-restricted-imports`, modules détectés dynamiquement). Validé reviewer + tester. Limites connues : imports dynamiques, chemins à segments intercalés (`../../modules/x`), profondeur relative > 2 |
| 2026-08-23 | Phase 0 / Package `shared-auth` (@saas/shared-auth) créé : fonctions pures `validateAccessTokenPayload` + `assertTenantAccess`, erreurs typées, zéro dépendance framework. Adaptateurs API amincis (jwt.strategy, TenantGuard), messages HTTP inchangés. Dockerfiles api/web corrigés (build du package avant l'API — TS2307 détecté en review). Cycle review : 1 refus → corrections → APPROUVÉ. Tests : +12 unit (package), 68 API intacts |
| 2026-08-23 | Phase 0 / Événements domaine : port `DomainEventPublisher` + file BullMQ `events` (processor stub qui logue sans exposer le payload). `user.registered` publié uniquement à la création réelle, `project.created` après succès. Reviewer APPROUVÉ ; typage durci (`type: DomainEventType`). Remarques suivi : pattern outbox quand de vrais consommateurs arriveront, minimisation PII si bus inter-services, test BullMQ réel à rejouer avec Redis dispo. Tests : 22 suites / 70 API |
| 2026-08-23 | Mise à jour de la documentation après Phase 0 : README (package shared-auth, commandes), AGENTS.md (règle d'or n°7 frontières de modules), docs/rules/contexts architecture + événements domaine, statistiques à jour (9 ports, 24 suites / 82 tests) |
| 2026-08-23 | Rate limiting : @nestjs/throttler v6.5.0 en garde globale APP_GUARD. Tracking IP-only v1 (clé user/tenant usurpable avant JWT guard — documenté). Kill-switch THROTTLE_ENABLED (e2e forcés off), THROTTLE_TTL_SECONDS/LIMIT env-driven, TRUST_PROXY validé et normalisé (crash 'true' corrigé en review), warning au boot si désactivé en prod. @SkipThrottle health, @Throttle strict sur routes auth publiques + Swagger 429. Test comportemental permanent (429 / SkipThrottle / kill-switch). Cycle review : 1 refus → corrections → APPROUVÉ. Tests API : 24 suites / 84. Suivi : storage Redis multi-réplicas, quotas tenant/user post-auth |

| 2026-08-24 | Analyse TASKS.md + housekeeping : « Rate Limiting » déplacé vers Terminé (complétion confirmée par la session du 08-23), annotations « prérequis Phase 1 » ajoutées sur logging structuré, migrations et monitoring |
| 2026-08-25 | Vérification Refresh Token : tâche déjà entièrement câblée (port, use case, store Redis hashé, controller, BFF cookies, e2e 328 lignes / 6 scénarios). Marquée [x] dans Priorité Haute. |
| 2026-08-25 | Email réel : SmtpEmailSender (nodemailer) créé dans infra/email/, factory binding dans QueueModule (SMTP_HOST défini → SMTP, sinon fallback LoggerEmailSender), config SMTP optionnelle (6 vars), 3 tests unitaires. Reviewer APPROUVÉ, Tester VERT (108 tests, typecheck, lint, build). Sprint 1 : 2/3 terminé (Refresh Token ✅, Email réel ✅). |
| 2026-08-25 | Frontend Tests : Vitest + jsdom installés, 64 tests dans 10 fichiers (lib api/auth/members/projects + BFF route handlers exchange/refresh/members/projects). Reviewer APPROUVÉ, Tester VERT (64 frontend + 108 API). Sprint 1 : 3/3 terminé ✅. |
| 2026-08-25 | Logging structuré : Pino (nestjs-pino) + correlation IDs (x-correlation-id middleware), RequestLoggingInterceptor (method/url/statusCode/duration/correlationId/tenantId/userId), security logging dans TenantGuard (mismatch attempts), PII masking (maskEmail utilitaire partagé), LOG_LEVEL/LOG_FORMAT env vars. 4 fichiers créés (middleware, interceptor, utils, tests), 11 fichiers modifiés. Reviewer : 1 refus (DRY maskEmail) → corrections → APPROUVÉ. Tests : 31 suites / 120 tests API. |
| 2026-08-25 | Migration scripts TypeORM : `data-source.ts` (DataSource CLI autonome), `tsconfig.cli.json`, migration initiale `InitialSchema1700000000000` (3 tables, 1 enum, 5 index uniques), `scripts/migrate.js` (wrapper programmatique contournant les bugs CLI du monorepo), `synchronize: false`. Revue APPROUVÉE, 120 tests VERTS. Prérequis Phase 1 validé ✅. |
| 2026-08-25 | Monitoring Prometheus + Grafana : port `MetricsCollector` (core/), adaptateur `PromClientMetricsCollector` (infra/) avec `categorizeError()` bornant la cardinalité des labels (5 catégories), 12 métriques custom (BullMQ, business, email, health). Docker Compose : Prometheus + Grafana avec provisioning automatique, dashboard 12 panels. Health check Redis injecté via provider `REDIS_CLIENT` (plus de `new Redis()` par appel). Reviewer 1 refus (datasource UID + cardinalité erreurs) → corrections → APPROUVÉ. 33 suites / 135 tests VERTS. Prérequis Phase 1 validé ✅. |
| 2026-08-25 | Module Facturation : entités `Invoice` + `Subscription` (core/domain), ports repository + `PaymentGateway`, 4 use cases (create/list/get invoice, handle Stripe webhook), adaptateur Stripe (`infra/payment/`), `StripeWebhookGuard` (HMAC signature), rawBody config dans `main.ts`, migration TypeORM (`AddBillingTables`). 2 erreurs domaine (`InvoiceNotFoundError`, `PaymentFailedError`), 3 events (invoice.created, invoice.paid, subscription.created). Reviewer 2 refus → 3 itérations corrections → APPROUVÉ. 37 suites / 146 tests VERTS. |
| 2026-08-26 | Module Analytics : port `AnalyticsService` enrichi (4 méthodes : getTenantMetrics, getPlatformOverview, getTenantActivity, getTenantTrends), 4 use cases, adapter `TypeOrmAnalyticsService` (SQL + MongoDB aggregation audit logs), controller 4 endpoints (`/tenant`, `/overview`, `/activity`, `/trends`). DTOs class-validator bornés (`limit` 1-100, `days` 1-365), whitelist tables SQL, gap-filling tendances temporelles. Reviewer APPROUVÉ (2 corrections : bornes query params + whitelist tables). 40 suites / 162 tests VERTS. |
| 2026-08-26 | Analytics improvements : `RolesGuard` + decorator `@Roles()` dans `common/guards/` (defense-in-depth sur `/overview`, owner/admin only), 6 DTOs réponse Swagger (`@ApiProperty` sur chaque champ), 13 tests e2e (métriques, overview RBAC 200/403, activity, trends, auth 401/401, query params bornés). Corrections reviewer : 1 `import type` manquant. 41 suites / 170 tests VERTS. |
| 2026-08-26 | Intégration n8n : entité `Workflow` (core/domain), ports `WorkflowRepository` + `N8nGateway`, 4 use cases (create/list/trigger/toggle), adaptateur `HttpN8nGateway` + `TypeOrmWorkflowRepository`, `N8nWorkflowProcessor` BullMQ sur file dédiée `QUEUES.N8N` (fan-out depuis le publisher), webhook callback n8n (fail-closed guard, constant-time), RBAC owner/admin + validateur SSRF (`isSafeWebhookUrl`), migration `AddN8nWorkflowsTable`. Reviewer : 1 refus (C1 : DI N8N_GATEWAY hors portée → bootstrap en échec ; M1 : 2 workers sur QUEUES.EVENTS ; M2 : webhook + skip-throttle + fail-open ; M3 : RBAC ; M4 : SSRF ; m1-m8 mineurs) → corrections → APPROUVÉ. Tests : 50 suites / 216 unit + 9 suites / 82 e2e + 64 web VERTS. |
| 2026-08-30 | README.md restructuré et complété (164 → 355 lignes) : features à jour (facturation, analytics, n8n, monitoring, logging structuré, événements domaine), tableau modules & endpoints, section Contribution nouvelle, feuille de route microservices, dépannage/FAQ. Reviewer : 1 refus (3 stats fausses : 26 use cases vs 21, 10 controllers vs 8, 6 BFF route handlers vs 5) → corrections dans README ET TASKS.md → APPROUVÉ. Stats re-vérifiées par comptage statique (audit reviewer) : domains entities, files BullMQ=5, 17 ports DI, tests 50/216 + 10/64 + 9/82 exacts. Tâche « README.md » marquée [x]. |
| 2026-08-30 | **Performance** (query optimization, pagination curseur, index review) : types `CursorPage`/`CursorParams` dans core (ports/pagination.ts), pagination **keyset** `(createdAt,id)` sur les listing users/projects/invoices/workflows (contrat `{ items, nextCursor }`), codec curseur centralisé `infra/persistence/typeorm/cursor.ts` (base64url, décode strict → 400), DTOs bornés (limit 1-100, cursor validé) + controllers, migration `1700000000003-AddPerformanceIndexes` (7 index), index Mongoose audit-log (2 composés), correction bug SQL analytics (`created_at` au lieu de `createdAt` sur invoices → trends renvoyaient 0) + fix `fillGaps` (normalisation clé date), Swagger n8n paginé. Reviewer : 1 refus (M1 e2e isolation curseur cross-tenant manquant, M2 curseur malformé → 500 au lieu de 400 + DRY) → corrections → APPROUVÉ. Tester : VERT (10 e2e / 90 tests réels contre les vraies DB, probe HTTP pagination sans doublon/omission, isolation 2 directions) + fix test TRUNCATE tenants dans invoices e2e. Tests : 51 suites / 227 unit + 10/64 web + 10 suites / 90 e2e VERTS. Légende : index à appliquer via `npm run migration:run` (synchronize:false). |
| 2026-08-31 | **Pattern Transactional Outbox** (durabilité des événements domaine) : écriture durable dans une table `outbox` PostgreSQL avant publication, garantie at-least-once. `OutboxEntry` (core/domain), port `OutboxRepository`, `TypeOrmOutboxRepository` (findPending `FOR UPDATE SKIP LOCKED`, markProcessed/markRetry + dead-letter à `maxAttempts`), `OutboxPublisher` (fournit `DOMAIN_EVENT_PUBLISHER`), `OutboxRelayProcessor` (worker BullMQ self-rescheduled sur queue `outbox`, fan-out `events`+`n8n` via `BullMqEventFanout` → `PublishResult{deliveredQueues}`, markProcessed si file canonique `events`, sinon retry). Types événement déplacés en `core/domain/domain-event.ts` (ré-export par le port). Migration `1700000000004-AddOutboxTable`, env vars `OUTBOX_BATCH_SIZE`/`OUTBOX_POLL_INTERVAL_MS`/`OUTBOX_MAX_ATTEMPTS` whitelistées. Reviewer : 1er REFUS (C1 fanout ne signalait jamais l'échec → PROCESSED à tort, C2 FAILED jamais rejoué, M6 config évincée, M8 concurrence multi-instance) → corrections → APPROUVÉ. Tester : VERT (21 nouveaux tests : publisher 4, relay 7, repo 7, fanout 3 ; 54 suites / 245 unit + lint + typecheck). E2E outbox non exécuté (pas de Docker) mais écrit + revu statiquement : vérif à faire en réel (SKIP LOCKED concurrent, migration, timing, dead-letter). Limite connue : pas encore d'atomicité transactionnelle totale entre l'entité métier et l'insertion outbox (persistance best-effort après commit). |
| 2026-08-31 | **Atomicité transactionnelle de l'outbox** (élimine la dernière limite) : port `TransactionManager` (core/application, framework-free) + implémentation `TypeOrmTransactionManager` (infra) avec `TransactionContextStorage` (AsyncLocalStorage) propageant l'`EntityManager` ambiant aux repositories SANS changer leurs signatures de ports. Les use cases `register-user`, `create-project`, `create-invoice`, `handle-stripe-webhook` wrap leur persistance + publication outbox dans `runInTransaction` : entité ET outbox commitées ou rollbackées ensemble ; `auditGateway.emit` (BullMQ) et effets de bord asynchrones restent HORS transaction. Repos TypeORM résolvent le manager ambiant via `getActiveManager()`. Enregistrement `TRANSACTION_MANAGER` dans PersistenceModule (@Global). Reviewer : 1er REFUS (C6 : `connect()`/`startTransaction()` hors try → fuite de connexion si startTransaction échoue après connect) → corrections (try/finally englobant, `release()` garanti sur tous les chemins, rollback jamais appelé sur transaction non démarrée) + formatage inject multi-lignes → APPROUVÉ. Tester : VERT + tests durcis (transaction-manager : échec connect / échec startTransaction → release garanti sans fuite ; create-invoice : erreur repository → publish non appelé ; assertion explicite runInTransaction). 55 suites / 251 unit + lint + typecheck VERTS. E2E atomicité (échec insertion outbox → rollback entité, et inversement) à valider en réel (DB dispo). |
| 2026-09-02 | **Observabilité distribuée** : correlation IDs propagés dans les messages BullMQ + tracing inter-services. Port `CorrelationContext` (core/, framework-free, `getCorrelationId()` + `runWithCorrelationId<T>`), implémentation `AsyncLocalStorageCorrelationContext` (ALS, même pattern que `TransactionContextStorage`), `CorrelationModule` global (`@Global()`, injecté dans `AppModule`). Middleware adapté : `next()` wrappé dans ALS + `request['correlationId']` conservé. Propagation dans 3 adaptateurs queues (`BullMqEmailQueue`, `BullMqAuditGateway`, `BullMqEventFanout`) — `correlationId` attaché conditionnellement aux job data. Colonne `correlationId` nullable ajoutée à la table `outbox` (migration `1700000000005-AddOutboxCorrelationId`, camelCase). `OutboxPublisher` lit ALS et stocke le `correlationId`. Relay processor reseed l'ALS avant `fanout.publish`. 4 processors (`AuditProcessor`, `EmailProcessor`, `EventsProcessor`, `N8nWorkflowProcessor`) seed l'ALS depuis `job.data?.correlationId` et loguent le champ. Champs ajoutés : `DomainEvent.correlationId?`, `AuditLogEntry.correlationId?`, `OutboxEntry.correlationId: string | null`, `OutboxEntity.correlationId`, `AuditLogSchema.correlationId?`. Tests : 58 suites / 272 tests (5 nouvelles specs ALS + middleware + 2 queue adapters). Reviewer APPROUVÉ (0 critique, 0 majeur). Tester VERT (typecheck/lint/build 0 erreur). Rétrocompatibilité : tous les champs optionnels, jobs avant déploiement consommables sans crash. |
| 2026-09-02 | **Extraction workers** (Phase 1) : `audit` + `email` consommateurs BullMQ rendus déployables dans un **process/service séparé**, en plus du monolithe. `WorkerModule` (`infra/workers/`) orchestre UNIQUEMENT `AuditProcessor` + `EmailProcessor` (pas events/n8n/outbox/fanout), bootstrap `worker.ts` (`NestFactory.createApplicationContext`, graceful shutdown SIGTERM/SIGINT, `WorkerLifecycleLogger`). Sélection conditionnelle `WORKERS_ENABLED` (défaut `true` = workers dans l'API ; `false` = process dédié, l'API continue d'ENQUEUER via `EMAIL_QUEUE`/`AUDIT_GATEWAY`). Helpers DRY : `bullmq-root-options.ts` (config Redis BullMQ) + `email-sender.factory.ts` (SMTP/Logger) réutilisés par `QueueModule` ET `WorkerModule`. Build produit `dist/worker.js`, scripts `start:worker`/`dev:worker`. Whitelist env + `workersConfig`. Tests : 62 suites / 295 tests (nouvelles specs consumer-workers, worker.module, bullmq-root-options, email-sender.factory, env.validation). Reviewer APPROUVÉ (0 critique, 0 majeur — 4 remarques mineures). Tester VERT (bootstrap réel du worker : démarrage + graceful shutdown). `core/` intact, multi-tenant non affecté, aucun secret. |
| 2026-09-04 | **API Gateway — consolidation du BFF comme edge naturel** : refactoring frontend non commité de la session précédente analysé et complété. `apps/web/src/lib/api-config.ts` : `apiBaseUrl()`/`apiUrl(path)` centralisent l'URL de l'API (fallback construit depuis `API_PREFIX`/`API_VERSION` de `@saas/shared`, chaîne vide → fallback, normalisation double slash + leading slash). `apps/web/src/lib/route-handler.ts` : `handleApiError()` extrait le mapping `ApiError`→HTTP (401 « non authentifié », statut→message, inconnu→500 « Erreur interne du serveur »), supprimant ~70 lignes dupliquées dans 5 route handlers. Les 6 route handlers BFF (exchange, refresh, members/[id], members/[id]/invite, projects, projects/[id]) + `lib/api.ts` + page `/login` convergent vers les helpers (plus aucune duplication résiduelle en `src` hors tests). `vitest.config.ts` : `esbuild: { jsx: 'automatic' }` pour tester le premier spec `.tsx`. Reviewer APPROUVÉ (0 critique, 0 majeur — 3 nitpicks minor) ; delta correctif `apiUrl` re-reviewé APPROUVÉ. Tester VERT : 13 suites / 75 tests web (+2 tests gaps : chaîne vide `NEXT_PUBLIC_API_URL`, double trailing slash), typecheck/lint 0 erreur. Aucun impact multi-tenant (headers `x-tenant-id`/Bearer inchangés dans `apiFetch`), aucun secret exposé. Dernière tâche de la feuille de route cochée → **projet 100 %**. |
| 2026-09-02 | **Extraction Facturation — Option A** (Phase 1, progressive dans le monolithe, driven confirmé) : isolement du bounded context billing DANS le monolithe à faible risque, sans service dédié ni DB séparée. **Contrat partagé** : `packages/shared/src/types/billing.ts` (InvoiceId/SubscriptionId, enums InvoiceStatus/SubscriptionStatus, interfaces contractuelles InvoiceContract/SubscriptionContract) + `billing-events.ts` (BILLING_EVENT_TYPES 6 types, payloads typés) — frameowrk-free, `core/domain` les importe/ré-exporte comme source de vérité unique. **Webhook = producteur d'événements outbox complet** : `handle-stripe-webhook` publie désormais `invoice.failed`, `subscription.updated`, `subscription.deleted` ATOMIQUEMENT (dans `runInTransaction`, pattern appliqué à `invoice.failed` jusque-là hors transaction), en plus d'`invoice.paid`. **Gestion subscriptions réelles** (répare le trou `subscription.created` jamais émis) : nouveau `CreateSubscriptionUseCase` + route `POST /billing/subscriptions` (JwtAuthGuard + TenantGuard, `actorId: user.id`), DTO activé. Publications d'événements avec payloads typés du contrat shared. Décision d'architecture : PAS de file BullMQ `billing` dédiée ni de BillingEventsProcessor (éviter artefact/duplication avec la file `events` existante via fanout outbox) ; PAS de `RolesGuard` sur la création de subscription (reste cohérent avec `POST /billing/invoices`). Reviewer : 1er REFUS (M1 actorId audit = tenantId au lieu de user.id, m1 payloads typés non branchés) → corrections → APPROUVÉ (0 critique, 0 majeur). Tester VERT : typecheck/lint/unit 63 suites / 299 tests (+1 suite/+4 tests, zéro régression) ; e2e non exécuté (infra DB/Mongo/Redis indisponible, attendu). Analytics/SQL et routes /invoices inchangés, aucun secret, core/ framework-free. |
| 2026-09-13 | **Audit sécurité multi-tenant** (revue orchestrateur du code réel, sur demande utilisateur « potes-tu avoir des failles ? ») : **1 faille CRITIQUE + 2 MAJEURES + 3 MOYENNES** identifiées et ajoutées au TASKS (section « 🚨 Sécurité »). 🔴 **SEC-1** : slug tenant dérivé du local-part email + rejoin silencieux sur collision → fusion de tenants inter-domaines + squatting + adhésion forcée (`auth.service.ts:45-49`, `register-user.use-case.ts:43-49`). 🟠 **SEC-2** : state OAuth généré (`auth.controller.ts:64`) jamais vérifié au callback → login CSRF. 🟠 **SEC-3** : `TenantGuard` fail-open sans `request.user` (`tenant.guard.ts:25-45`). 🟡 **SEC-4** : `/analytics/overview` ouvert à tout owner/admin (rôles scopés tenant) → fuite d'agrégats plateforme (décision produit requise). 🟡 **SEC-5** : header `x-tenant-id` non validé en format. 🟡 **SEC-6** : kill-switch throttler en prod = simple log alors que `security.md` promet une erreur (`main.ts:34-42`). Vérifié sain : filtrage `tenantId` systématique dans tous les repos, ports contractuels, rotation refresh one-time, RBAC rôles (pas de self-elevation), index uniques `(tenantId, email)/(tenantId, slug)`. Pipeline de correction : codegen → reviewer → tester → commit par couche, ordre SEC-1 → SEC-2/3 → SEC-4/5/6. |
 
---

*Mis à jour : 2026-09-13 — Audit sécurité multi-tenant : 6 failles documentées (1 critique, 2 majeures, 3 moyennes) — projet à 100 % côté fonctionnel, correctifs de sécurité SEC-1 à SEC-6 à implémenter*
