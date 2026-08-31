# Règles d'architecture

## Clean Architecture

L'API NestJS suit une architecture en couches. Le sens des dépendances pointe
toujours vers le centre (`core/`).

```
core/
├── domain/          # entités, value objects — aucune dépendance externe
└── application/     # use cases + ports (interfaces de repositories/services)
infra/               # adaptateurs : TypeORM, Mongoose, Redis, auth
modules/             # composition root : controllers + injection Nest
common/              # filtres, guards, decorators transverses
```

### Règles impératives

1. **Interdiction** : `core/` ne peut importer NestJS, TypeORM, Mongoose,
   BullMQ, cache-manager, ni aucun framework.
2. Les use cases dépendent de **ports** (interfaces) référencés par symboles :
   `TENANT_REPOSITORY`, `USER_REPOSITORY`, `PROJECT_REPOSITORY`,
   `AUDIT_GATEWAY`, `EMAIL_QUEUE`, `EMAIL_SENDER`, `DOMAIN_EVENT_PUBLISHER`,
   `OUTBOX_REPOSITORY`, `TRANSACTION_MANAGER`, `ANALYTICS_SERVICE`,
   `N8N_GATEWAY`, `WORKFLOW_REPOSITORY`, `PAYMENT_GATEWAY`,
   `METRICS_COLLECTOR`, etc.
3. Les adaptateurs `infra/` implémentent les ports et sont enregistrés comme
   providers Nest (`{ provide: SYMBOL, useClass: ... }`).
4. Les modules Nest = **composition root** uniquement (câblage), pas de logique
   métier dans les controllers.
5. Les entités de persistance (`TypeOrm*Entity`, schémas Mongoose) restent dans
   `infra/` et sont converties en entités du domaine (`toDomain()`).
6. **Frontières de modules** : aucun import direct entre dossiers frères de
   `src/modules/*`. Toute communication inter-modules passe par les ports et
   use cases du `core/application`. Règle appliquée par ESLint
   (`no-restricted-imports`, modules détectés dynamiquement) dans
   `apps/api/eslint.config.mjs`.

## Packages partagés

- `packages/shared` (@saas/shared) : constantes (`QUEUES`, clés Redis, config
  API) et types transverses.
- `packages/shared-auth` (@saas/shared-auth) : logique d'authentification
  réutilisable par de futurs services — 100 % framework-free (aucune dépendance
  NestJS/passport/jsonwebtoken) :
  - `validateAccessTokenPayload(payload: unknown)` : validation des claims JWT
    (`sub` + `tenantId` requis).
  - `assertTenantAccess(userTenantId, requestTenantId)` : la règle d'isolation
    inter-tenants en un point unique.
  - Erreurs typées (`InvalidAccessTokenPayloadError`, `TenantMismatchError`)
    traduites en HTTP par les adaptateurs de l'API (`jwt.strategy`,
    `TenantGuard`), messages inchangés.

## Événements domaine — Transactional Outbox

- Port `DomainEventPublisher` (`core/application/ports/domain-event-publisher.ts`)
  + catalogue typé `DOMAIN_EVENT_TYPES` (défini dans `core/domain/domain-event.ts`).
- Chaque événement porte obligatoirement un `tenantId` et un payload minimal
  non sensible.

### Atomicité (écriture)
- Les use cases qui persistent + publient passent par le port
  `TransactionManager` (`core/application/ports/transaction-manager.ts`,
  `TRANSACTION_MANAGER` symbol) : entité métier ET `OutboxEntry` dans le même
  `runInTransaction` → commitées ou rollbackées ensemble.
- Implémentation `infra/` : `TypeOrmTransactionManager` + `TransactionContextStorage`
  (AsyncLocalStorage). Les repositories TypeORM résolvent l'`EntityManager`
  ambiant via `getActiveManager()` SANS changer leurs signatures de ports.
- L'`auditGateway.emit` (BullMQ) et les effets de bord asynchrones restent
  **hors** transaction (ne jamais bloquer la transaction sur une file Redis).

### Livraison (at-least-once)
- `OutboxRelayProcessor` (queue `outbox`) lit les `pending` avec
  `FOR UPDATE SKIP LOCKED` et fan-out vers `events` + `n8n` ; dead-letter à
  `maxAttempts`. Le mark `PROCESSED` dépend de la file canonique `events`.

### Consumers
- File `events` : consommateurs des événements (logique partagée par les
  services métiers).
- File `n8n` : déclenche les workflows d'automatisation du tenant
  (`N8nWorkflowProcessor`).
- Files `audit` et `email` : publication asynchrone (audit Mongo / envoi SMTP)
  — hors transaction, best-effort.

## SOLID

- **S** : chaque classe a une seule raison de changer.
- **O** : extension via composition/interfaces, pas de modification des classes
  existantes.
- **L** : les implémentations respectent les contrats des ports.
- **I** : des ports fins (spécifiques), pas de monolithe d'interface.
- **D** : dépendre des abstractions (`@Inject(SYMBOL)`), pas des classes concrètes.

## Frontend (Next.js)

- `src/app` : pages App Router.
- `src/lib` : clients (API, auth).
- Les composants serveur font les appels API (token en cookie httpOnly).
- Le multi-tenant : cookie `tenant_id` + header `x-tenant-id`.
