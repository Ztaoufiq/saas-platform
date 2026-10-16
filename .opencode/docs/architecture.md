# Documentation d'architecture

> Plateforme SaaS multi-tenant : monolithe modulaire NestJS (Clean Architecture) + BFF Next.js.
> Ce document sert aussi de **contexte de référence pour les agents opencode** (voir la section « Orchestration opencode »).

## Vue d'ensemble

```
┌──────────────┐         ┌───────────────────────────────────────────────┐
│  Next.js     │  HTTP   │  NestJS (apps/api)                            │
│  (apps/web)  │ ──────▶ │  modules → use cases (core) → ports → infra   │
└──────────────┘   JWT   └───────┬──────────────┬───────────────┬────────┘
                                 │              │               │
                          PostgreSQL       MongoDB/           Redis
                          (TypeORM)       DocumentDB         (cache + BullMQ)
                                          (Mongoose)
```

- **Frontend** : Next.js 15 App Router, React 19, BFF via route handlers.
- **API Gateway (feuille de route)** : matérialisée par le BFF Next.js comme edge naturel consolidé — helpers `lib/api-config.ts` (`apiBaseUrl` / `apiUrl` depuis `@saas/shared`) et `lib/route-handler.ts` (`handleApiError` DRY) pour tous les route handlers ; pas de gateway dédiée tant qu'aucun driver d'extraction de services n'existe.
- **Backend** : NestJS 11 en Clean Architecture (monolithe modulaire).
- **Persistance** : PostgreSQL (relationnel), MongoDB (audit/agrégations), Redis (cache + files BullMQ).
- **Automations** : n8n self-hosté (EKS) déclenché par les événements domaine.

## Diagramme d'architecture (GitDiagram)

Diagramme généré par GitDiagram à partir du dépôt `ztaoufiq/saas-platform`, retranscrit en Mermaid (versionnable, diffable, lisible par les agents).

```mermaid
flowchart TD
    user(("Utilisateur<br/>de la plateforme"))

    subgraph WEB["Web application — apps/web"]
        pages["Pages et UI"]
        bff["Route handlers (BFF)"]
        clients["API clients"]
        pages -->|soumet| bff -->|utilise| clients
    end

    subgraph SEARCH["Search service (à confirmer, cf. écarts)"]
        sEndpoints["Search endpoints"]
        sIndexer["Index worker"]
        sDedup[("Event deduplication")]
        sES[("Elasticsearch index")]
        sRead[("Postgres read models")]
        sEndpoints -->|invoque| sIndexer
        sEndpoints -->|interroge| sES
        sEndpoints -->|enrichit depuis| sRead
        sIndexer -->|déduplique| sDedup
        sIndexer -->|met à jour| sES
        sIndexer -->|enrichit depuis| sRead
    end

    subgraph API["Platform API — apps/api/src/modules"]
        auth["Auth<br/>auth.controller.ts"]
        tenants["Tenant resources"]
        billing["Billing endpoints"]
        analytics["Analytics endpoints"]
        n8nCtl["Workflow endpoints<br/>n8n.controller.ts"]
        guard["Tenant & RBAC<br/>tenant.guard.ts"]
        tenants -->|vérifie l'accès| guard
    end

    subgraph CORE["Domain & application — core/"]
        usecases["Business use cases"]
        entities["Domain entities"]
        usecases -->|applique les règles| entities
    end

    subgraph INFRA["Adapters & services — infra/"]
        oauth["OAuth & JWT adapter"]
        pg[("PostgreSQL persistence")]
        stripe["Stripe payments"]
        queues["Queues & events<br/>BullMQ + Outbox"]
        n8nInt["n8n integration"]
        mail["Email delivery"]
        audit[("Audit storage<br/>MongoDB")]
        queues -->|envoie les mails| mail
        queues -->|enregistre l'audit| audit
    end

    user -->|utilise| pages
    user -->|recherche| sEndpoints
    clients -->|appelle l'API| auth
    clients -->|appelle l'API| tenants
    clients -->|appelle la recherche| sEndpoints

    tenants -->|invoque| usecases
    billing -->|invoque / webhook| usecases
    n8nCtl -->|invoque| usecases
    analytics -->|invoque| usecases

    auth -.->|authentifie| oauth
    usecases -.->|persiste via ports| pg
    usecases -.->|facture via| stripe
    usecases -.->|publie les événements| queues
    queues -.->|déclenche les workflows| n8nInt
```

### Lecture du diagramme

| Zone | Correspondance dans le code | Règle |
|---|---|---|
| Web application | `apps/web` (Next.js) | Appelle l'API uniquement via les route handlers / clients |
| Platform API | `apps/api/src/modules/*` | Composition roots, **aucun import entre modules** |
| Domain & application | `core/domain`, `core/application` | Aucune dépendance vers le framework ni l'infra |
| Adapters & services | `infra/*` | Implémentent les ports de `core/application` |
| Flèches pointillées | Dépendance via un **port** (inversion de dépendance) | Jamais d'import direct de `infra` depuis `core` |

### Écarts entre le diagramme généré et la documentation

À vérifier (GitDiagram infère depuis le code, il peut se tromper) :

1. **Search service / Elasticsearch / Postgres read models** : présents dans le diagramme, absents de la doc et de la stack annoncée. Soit un module de recherche existe réellement (à documenter : Elasticsearch, index worker, read models), soit c'est une inférence erronée à retirer du diagramme.
2. **MongoDB** : le diagramme montre seulement « Audit storage » — cohérent avec l'usage audit/agrégations.
3. **Redis (cache)** : n'apparaît que sous la forme « Queues & events » (BullMQ) ; le rôle cache n'est pas représenté.
4. **Modules `users`, `projects`, `health`, `monitoring`** : non représentés individuellement dans le diagramme (regroupés dans « Tenant resources » / API).

## Couches (backend)

| Couche | Rôle | Dépendances autorisées |
|---|---|---|
| `core/domain` | entités, value objects, agrégats (DDD tactique) | aucune |
| `core/application` | use cases, ports | domain |
| `infra` | adaptateurs (TypeORM, Mongoose, Redis, auth) | core (ports) |
| `modules` | controllers, composition root | core + infra |
| `common` | guards, filtres, decorators | infra |

### Rich Domain Model (DDD tactique)

- **`AggregateRoot`** (`core/domain/aggregate-root.ts`) — socle framework-free pour les agrégats riches. Comportement : `protected record(event: DomainEvent)` bufferise les événements, `pullDomainEvents()` les retourne et vide le buffer (flush dans la couche application).
- **Entités riches** : logique métier (invariants, transitions d'état) portée par l'entité (ex. `Workflow`, `OutboxEntry`). `static create()` est conservé pour la réhydratation/création (sans événement) ; les factories/comportements de transition émettent des événements le cas échéant.
- **Repository `save(entity)`** : les mutations passent par `save(entity)` (upsert optimiste avec versionnement explicite). La logique métier est retirée des repositories au profit des agrégats.
- **Pattern** : use case = *charger (tenant-scoped) → muter via l'agrégat → `save` → flush outbox dans `runInTransaction`*. Isolation multi-tenant stricte (filtres `tenantId` dans toutes les lectures/écritures). |

## Multi-tenant

- Identité : `tenantId` porté par le JWT (`sub`, `tenantId`, `email`, `role`).
- Transport : header `x-tenant-id` sur chaque requête protégée.
- Vérification : `TenantGuard` (header == JWT tenantId), logique déléguée à `assertTenantAccess` du package partagé `@saas/shared-auth` (100 % framework-free, réutilisable par de futurs services) ; la validation des claims JWT passe par `validateAccessTokenPayload` du même package.
- RBAC : `RolesGuard` + `@Roles()` (owner/admin/member) en defense-in-depth.
- Données : chaque repository filtre par `tenantId` (ex. `findById` → `where: { id, tenantId }`).

## Frontières de modules

- Les dossiers de `src/modules/*` (auth, tenants, users, projects, health, billing, analytics, n8n, monitoring) sont des **composition roots indépendants** : aucun import direct entre eux.
- Toute communication inter-modules passe par les ports et use cases exposés dans `core/application`.
- Règle appliquée automatiquement par ESLint (`no-restricted-imports`, modules détectés dynamiquement via `apps/api/eslint.config.mjs`) — un nouveau module est couvert dès sa création.

## Flux d'authentification

```mermaid
sequenceDiagram
    actor U as Utilisateur
    participant W as apps/web
    participant A as API (AuthService)
    participant P as Fournisseur OAuth2
    participant R as Redis

    U->>W: GET /login
    W->>A: GET /api/v1/auth/login
    A-->>U: redirection fournisseur
    U->>P: authentification
    P->>A: GET /api/v1/auth/oauth/callback?code=...
    A->>P: échange du code + profil
    A->>A: upsert tenant + user
    A-->>W: redirect /callback?token=...&tenantId=...
    W->>W: cookies access_token + tenant_id
    A->>R: refresh token (opaque, SHA-256, one-time)
```

1. Utilisateur → `GET /login` → `GET /api/v1/auth/login` (redirection fournisseur OAuth2).
2. Fournisseur → `GET /api/v1/auth/oauth/callback?code=...`.
3. `AuthService` échange le code, récupère le profil, upsert tenant + user.
4. JWT émis ; redirect vers `http://<web>/callback?token=...&tenantId=...`.
5. `apps/web` pose les cookies `access_token` + `tenant_id`.
6. **Refresh token rotation** : opaque, hashé SHA-256, one-time via Redis.

## Événementiel — Transactional Outbox (pattern clé)

6 files BullMQ sur Redis : `audit`, `email`, `events`, `billing`, `n8n`, `outbox`.

```mermaid
flowchart LR
    uc["Use case"] -->|runInTransaction| tx{{"Transaction PostgreSQL"}}
    tx --> ent[("Entité métier")]
    tx --> ob[("Table outbox")]
    ob --> relay["OutboxRelayProcessor<br/>FOR UPDATE SKIP LOCKED"]
    relay --> fan["BullMqEventFanout"]
    fan --> ev[["queue events (canonique)"]]
    fan --> n8nq[["queue n8n (best-effort)"]]
    n8nq --> wf["N8nWorkflowProcessor"] --> n8n["n8n (EKS)"]
    uc -. hors transaction .-> aq[["audit / email"]]
```

### Écriture (atomicité totale)

- Les use cases écrivent l'`OutboxEntry` en PostgreSQL **en même temps** que l'entité métier, via le port `TransactionManager` (`runInTransaction`).
- Implémentation : `TypeOrmTransactionManager` + `TransactionContextStorage` (AsyncLocalStorage) propageant l'`EntityManager` ambiant → les repositories résolvent le manager sans changer leurs signatures de ports.
- **Entité + outbox commitées ou rollbackées ensemble** (plus aucune fenêtre de perte d'événement). Exemples : `register-user`, `create-project`, `create-invoice`, `handle-stripe-webhook`.
- L'`auditGateway.emit` (BullMQ) et les effets de bord asynchrones restent **hors** transaction.

### Livraison (at-least-once)

- `OutboxRelayProcessor` (queue `outbox`) : `findPending()` avec `FOR UPDATE SKIP LOCKED` (concurrence multi-instance), `markProcessed` / `markRetry` + dead-letter à `maxAttempts`.
- Fan-out `BullMqEventFanout` → `events` (file canonique) + `n8n`. L'entrée est marquée `PROCESSED` dès que la file canonique `events` a reçu l'événement ; n8n reste best-effort.

### Événements domaine

- Catalogue typé `DOMAIN_EVENT_TYPES` (`core/domain/domain-event.ts`) : `user.registered`, `project.created`, `invoice.created`, `invoice.paid`, `subscription.created`.
- Chaque événement porte un `tenantId` et un payload minimal non sensible.

## n8n (workflow automation)

- Entité `Workflow` (par tenant) + port `N8nGateway` + `HttpN8nGateway`.
- `N8nWorkflowProcessor` (queue `n8n`) : pour chaque événement, déclenche les workflows **actifs** du tenant pour ce type d'événement, avec en-têtes `X-Tenant-Id` / `X-Event-Type` (+ secret webhook optionnel).
- Point d'entrée de secours : webhook callback `POST /n8n/webhook` avec guard fail-closed (HMAC constant-time) + validateur SSRF (`isSafeWebhookUrl`).

## Observabilité distribuée (correlation IDs)

- Port `CorrelationContext` (core/, framework-free) + implémentation `AsyncLocalStorageCorrelationContext` (`infra/correlation/`, module global).
- Le correlation ID (header `x-correlation-id`) est capté par le middleware, propagé dans les jobs BullMQ (audit, email, events, n8n) et persisté dans la table `outbox` (colonne `correlationId`) — source de vérité durable.
- Le relay outbox reseed l'ALS avant le fan-out et les processors restaurent le contexte depuis `job.data.correlationId` ⇒ traçage continu HTTP → outbox → relay → workers (prérequis pour le débogage multi-services).

## Workers consommables en process séparé

- `WorkerModule` (`infra/workers/`) + bootstrap `worker.ts` (`npm run start:worker`) ne consomme QUE les files `audit` et `email`.
- Flag `WORKERS_ENABLED` (défaut `true` = workers dans l'API HTTP ; `false` = process dédié, l'API continue d'ENQUEUER via `EMAIL_QUEUE` / `AUDIT_GATEWAY`).
- Helpers DRY partagés avec `QueueModule` : `bullmq-root-options.ts` (config Redis BullMQ) + `email-sender.factory.ts` (SMTP/Logger).
- Graceful shutdown (SIGTERM/SIGINT), `dist/worker.js` produit par le build.

## Déploiement (production)

- CI : GitLab CI → lint, typecheck, test, build, images Docker (ECR).
- Infra : Terraform (VPC, EKS, RDS, DocumentDB, ElastiCache, S3, ECR).
- Apps : Helm charts (api, web) sur EKS.

---

## Orchestration opencode

Section destinée aux agents opencode. Elle traduit l'architecture ci-dessus en **règles exécutables**. À adapter aux noms d'agents / commandes réellement définis dans `opencode.json` et `AGENTS.md`.

### Carte du dépôt (où agir)

| Zone | Chemin | Agent / responsabilité suggérée |
|---|---|---|
| Frontend + BFF | `apps/web` | agent *frontend* |
| API (controllers, composition roots) | `apps/api/src/modules/*` | agent *backend* |
| Domaine & use cases | `apps/api/src/core/*` | agent *backend* (revue stricte des dépendances) |
| Adaptateurs | `apps/api/src/infra/*` | agent *backend* / *infra-code* |
| Packages partagés | `@saas/shared`, `@saas/shared-auth` | agent *backend* ou *frontend* (impact transverse) |
| IaC & déploiement | Terraform, Helm, `.gitlab-ci.yml` | agent *devops* |

### Règles impératives pour tous les agents

1. **Sens des dépendances** : `domain ← application ← (infra, modules)`. Ne jamais importer `infra` ou `@nestjs/*` depuis `core/`.
2. **Aucun import entre `src/modules/*`** ; passer par un port/use case de `core/application`. ESLint (`no-restricted-imports`) fait foi.
3. **Multi-tenant** : tout repository filtre par `tenantId` ; toute route protégée passe par `TenantGuard` (+ `RolesGuard` si pertinent).
4. **Écriture d'événement** : un use case qui modifie une entité et émet un événement doit utiliser `TransactionManager.runInTransaction` et écrire l'`OutboxEntry` dans la même transaction. Ne jamais publier directement sur BullMQ pour un événement domaine.
5. **Nouvel événement domaine** : l'ajouter à `DOMAIN_EVENT_TYPES` avec `tenantId` et payload minimal non sensible.
6. **Correlation ID** : tout nouveau job BullMQ doit transporter `correlationId` et le restaurer dans le processor.
7. **Webhooks entrants** : HMAC constant-time, fail-closed ; URLs sortantes validées par `isSafeWebhookUrl`.
8. **Secrets** : jamais dans le code ni dans les payloads d'événements.

### Workflow type d'une tâche (orchestration)

```mermaid
flowchart LR
    plan["Agent plan<br/>(lit ARCHITECTURE.md)"] --> impl["Agent build<br/>(core → infra → module)"]
    impl --> chk["lint + typecheck + test"]
    chk -->|échec| impl
    chk -->|ok| rev["Agent review<br/>(frontières, tenantId, outbox)"]
    rev --> done["Commit / MR GitLab"]
```

Ordre d'implémentation conseillé pour une nouvelle fonctionnalité :
`core/domain` → `core/application` (use case + ports) → `infra` (adaptateur) → `modules` (controller + wiring) → `apps/web` (route handler + UI).

### Checklist de revue (agent *review*)

- [ ] Aucun import `infra` / framework dans `core/`
- [ ] Aucun import croisé entre `modules/*`
- [ ] `tenantId` présent dans les requêtes et événements
- [ ] Transaction + outbox pour les écritures émettrices d'événements
- [ ] `correlationId` propagé dans les nouveaux jobs
- [ ] Tests unitaires use case + test d'intégration repository
- [ ] `lint`, `typecheck`, `test`, `build` verts

### Maintenance de ce document

Le diagramme GitDiagram est régénérable (bouton *Regenerate*) mais peut dériver du code. Après toute évolution structurante (nouveau module, nouvelle file, nouveau service), mettre à jour la section « Diagramme d'architecture » et la table des écarts.