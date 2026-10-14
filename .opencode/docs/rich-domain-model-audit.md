# RDM-1 — Rapport d'analyse exhaustif : migration Anemic → Rich Domain Model

> **Livrable de l'étape RDM-1** du plan « 🏛️ Rich Domain Model — DDD tactique »
> (`.opencode/TASKS.md`, 2026-10-13).
> **Aucune modification de code** n'a été faite pour produire ce rapport : il est le
> fruit de la lecture intégrale du domaine, des use cases, des ports, des
> adaptateurs `infra/`, des `modules/` de composition root et de l'inventaire des
> tests, côté `apps/api` **et** `apps/search`.
> **Ce document est un gate** : il doit être validé par l'utilisateur avant RDM-2.

---

## 0. Périmètre et méthode

| Élément | Nombre |
|---|---:|
| Entités de domaine (API) | 7 |
| Entités de domaine (search) | 1 |
| Use cases (API) | 27 |
| Use cases (search) | 4 |
| Ports (API) | 23 fichiers |
| Ports (search) | 8 fichiers |
| Adaptateurs `infra/` (API) | 9 repositories/services + outbox + queues |
| Modules composition root (API) | 11 |
| Modules composition root (search) | 5 |
| Specs unitaires (API) | 69 fichiers |
| Specs unitaires (search) | 32 fichiers |
| Suites e2e (API) | 11 (+ `jest-e2e.setup.ts`) |
| Suites e2e (search) | 1 |
| Controllers appelant un repository directement | **0** |

> **Écart de comptage détecté** : `.opencode/TASKS.md` (tableau Statistiques)
> annonce **26 use cases (API)** ; le comptage réel des fichiers
> `core/application/use-cases/*.ts` (hors `.spec.ts`) donne **27**. À corriger lors
> d'une prochaine passe doc.

---

## 1. Inventaire exhaustif du domaine

### 1.1 Entités API (`apps/api/src/core/domain/`)

Toutes les entités API sont **anémiques** : constructeur `private`, factory
statique `create(props)`, champs `public readonly`, **aucune méthode d'instance**,
aucun invariant, aucune transition.

| Entité | Fichier | Champs | Méthodes | Invariants dans l'entité |
|---|---|---|---|---|
| `Tenant` | `tenant.entity.ts` (27 l.) | `id, name, slug, emailDomain: string\|null, createdAt` | `static create` | aucun |
| `User` | `user.entity.ts` (38 l.) | `id, tenantId, email, displayName, role: UserRole, createdAt` | `static create` | aucun |
| `Project` | `project.entity.ts` (36 l.) | `id, tenantId, name, slug, description: string\|null, createdAt, updatedAt` | `static create` | aucun |
| `Invoice` | `invoice.entity.ts` (53 l.) | `id, tenantId, stripeInvoiceId, amountCents, currency, status: InvoiceStatus, description, customerEmail, paidAt, createdAt, updatedAt` | `static create` | aucun |
| `Subscription` | `subscription.entity.ts` (53 l.) | `id, tenantId, stripeSubscriptionId, stripeCustomerId, planId, status: SubscriptionStatus, currentPeriodStart, currentPeriodEnd, createdAt, updatedAt` | `static create` | aucun |
| `Workflow` | `workflow.entity.ts` (42 l.) | `id, tenantId, name, n8nWorkflowId, webhookUrl, eventType, isActive, createdAt, updatedAt` | `static create` | aucun |
| `OutboxEntry` | `outbox-entry.entity.ts` (55 l.) | `id, tenantId, type: DomainEventType, payload, occurredAt, status: OutboxStatus, attempts, lastError, processedAt, createdAt, correlationId` | `static create` | aucun |

Types/enums : `TenantId` (alias string), `UserId`, `ProjectId`, `WorkflowId`,
`OutboxId`, `UserRole {owner,admin,member}`, `OutboxStatus {PENDING,PROCESSED,FAILED}`.
`InvoiceStatus` et `SubscriptionStatus` sont **ré-exportés depuis `@saas/shared`**
(source de vérité du contrat).

**Valeurs par défaut « enfouies » dans les factories** (règles implicites) :
- `Tenant.create` : `emailDomain ?? null`, `createdAt ?? new Date()`.
- `Invoice.create` : `currency ?? 'usd'`, `status ?? DRAFT`, `paidAt ?? null`.
- `Subscription.create` : `status ?? INCOMPLETE`, périodes `?? null`.
- `Workflow.create` : `isActive ?? true`.
- `OutboxEntry.create` : `status ?? PENDING`, `attempts ?? 0`, `processedAt ?? null`.

### 1.2 Entité search (`apps/search/src/core/domain/`)

| Entité | Fichier | Champs | Méthodes | Invariants |
|---|---|---|---|---|
| `SearchDocument` | `search-document.entity.ts` (54 l.) | `tenantId, resourceType, resourceId, fields, updatedAt` | `static create`, **`resourceKey()`** | **oui** : `tenantId` non vide, `resourceId` non vide (via `DomainError`) |

C'est la **seule entité déjà partiellement riche** (validation + méthode métier). À
considérer comme **modèle de référence** pour la cible.
Autres éléments du domaine search : `TenantId` (alias), `SearchIndexedEvent`
(interface), `searchEventId(event)` (fonction pure — identité stable de dédup),
`SEARCH_RESOURCE_TYPES`.

### 1.3 Erreurs de domaine (`core/errors/`)

| Erreur | Fichier | Code | Utilisée par |
|---|---|---|---|
| `DomainError` | `domain-error.ts` | (base) | toutes |
| `NotFoundError` | `domain-error.ts` | `<Entity>.NOT_FOUND` | projects, workflows, invoices… |
| `ConflictError` | `domain-error.ts` | `<Entity>.CONFLICT` | slug tenant/project |
| `ForbiddenError` | `domain-error.ts` | `<Entity>.FORBIDDEN` | RBAC, workflow inactif |
| `InvalidRefreshTokenError` | `domain-error.ts` | `REFRESH_TOKEN.INVALID` | rotation |
| `InvoiceNotFoundError` | `invoice-not-found.error.ts` | `INVOICE.NOT_FOUND` | billing |
| `N8nWorkflowNotFoundError` | `n8n-workflow-not-found.error.ts` | `N8N_WORKFLOW.NOT_FOUND` | n8n |
| `PaymentFailedError` | `payment-failed.error.ts` | `PAYMENT.FAILED` | webhook Stripe |
| `DomainError` (search) | `search/.../errors/domain-error.ts` | codes `SEARCH_DOCUMENT.*` | search |
| `SearchIndexError` | `search/.../errors/search-index.error.ts` | — | adaptateurs ES |

### 1.4 Événements de domaine (`core/domain/domain-event.ts`)

`DOMAIN_EVENT_TYPES = { USER_REGISTERED: 'user.registered', PROJECT_CREATED:
'project.created', ...BILLING_EVENT_TYPES }`. `BILLING_EVENT_TYPES` provient de
`@saas/shared` (`types/billing-events.ts`) : `invoice.created`, `invoice.paid`,
`invoice.failed`, `subscription.created`, `subscription.updated`,
`subscription.deleted`. Interface `DomainEvent { type, tenantId, occurredAt,
payload, correlationId? }`.

---

## 2. Entités anémiques — constat détaillé

Le domaine API est **100 % anémique** (0/7 entités avec comportement). Conséquence :
la logique métier est **éclatée en deux zones** :

1. **Use cases** — orchestration, garde-fous RBAC, transitions, publication
   d'événements, appels aux ports.
2. **Repositories `infra/`** — quelques méthodes portent de la logique métier
   (`toggleActive`, `markRetry`, mapping d'unicité), en plus du mapping TypeORM.

Aucune zone n'est le « bon endroit » : les invariants d'agrégat sont répartis entre
les deux, sans point de vérité unique. C'est la dette que RDM vise à résorber, **une
entité à la fois**, sans casser l'outbox transactionnel ni les ports/adapters.

---

## 3. Méthodes de repository portant de la logique métier

| Méthode | Fichier:ligne | Logique embarquée | Comportement cible |
|---|---|---|---|
| `WorkflowRepository.toggleActive` | `workflow.repository.ts:107-132` | bascule `isActive := !isActive`, not-found ×2 | `workflow.toggle()` (+ `activate`/`deactivate`) |
| `WorkflowRepository.create` (force `isActive:true`) | l.98 | invariant d'activation à la création | `Workflow.create` garantit l'invariant |
| `WorkflowRepository.findActiveByEventType` | l.134 | filtrage métier « actifs pour un type d'événement » | requête `save`/spec de repository conservée, mais l'état `isActive` explicite |
| `OutboxRepository.markRetry` | `outbox.repository.ts:82-102` | incrément `attempts`, **dead-letter** (`attempts >= maxAttempts` → `FAILED`), reset `processedAt` | `outbox.recordFailure(error, maxAttempts)` |
| `OutboxRepository.markProcessed` | `outbox.repository.ts:71-80` | `→ PROCESSED`, horodatage, clear `lastError` | `outbox.markProcessed()` |
| `OutboxRepository.findPending` | `outbox.repository.ts:54-69` | éligibilité `attempts < maxAttempts` (règle), claim `FOR UPDATE SKIP LOCKED` | `outbox.isEligible()` (règle) ; claim = infra |
| `InvoiceRepository.updateStatus` | `invoice.repository.ts:118-135` | transition de statut **sans garde** | `invoice.markPaid()`, `markFailed()`, `cancel()` |
| `SubscriptionRepository.updateStatus` | `subscription.repository.ts:94-113` | transition de statut **sans garde** | `subscription.activate()`, `markPastDue()`, `cancel()` |
| `UserRepository.updateRole` | `user.repository.ts:131-142` | mutation de rôle (autorisation ailleurs) | `user.changeRole(role)` + policy RBAC |
| `ProjectRepository.update` | `project.repository.ts:117-139` | réécriture + not-found (unicité ailleurs) | `project.rename()/changeSlug()/updateDescription()` |
| `ProjectRepository.mapPersistenceError` | `project.repository.ts:145-156` | `23505` → `ConflictError` (règle d'unicité pourtant décidée dans le use case) | invariant slug dans l'entité + policy |
| `OutboxPublisher.publish` (skip payload vide) | `outbox-publisher.ts:37-49` | validation du payload | à centraliser dans `OutboxEntry.create`/`DomainEvent` |
| `MongoSearchDedupStore.checkAndMark` | `mongo-search-dedup.store.ts:25-32` | first-wins atomique (invariant) | **reste infra** (atomicité DB) |
| `PgSourceEnricher.enrich` | `pg-source.enricher.ts:42-124` | projection PII / mapping par type | projection = infra ; politique d'indexation = domaine |

**Méthodes qui disparaîtraient** si l'entité exposait son comportement +
`repository.save(entity)` : `toggleActive`, `updateRole`, `updateStatus`
(×2), `markProcessed`, `markRetry`, et le `create` forçant `isActive:true`.

**Adaptateurs purement CRUD** (aucune logique à déplacer) :
`TypeOrmTenantRepository`, `TypeOrmInvoiceRepository`/`SubscriptionRepository`
(hormis la transition), `AuditLogRepository`, `ElasticSearchQueryRepository`,
`PgSearchSourceRepository`.

**Mécanisme transaction-aware** (à préserver absolument) :
`manager()` résout l'`EntityManager` ambiant via `TransactionContextStorage`
(AsyncLocalStorage). Tous les repos TypeORM API l'utilisent, **sauf
`findPending`** qui ouvre sa **propre** transaction (`FOR UPDATE SKIP LOCKED`) —
avec un risque de **SAVEPOINT** si appelé dans une transaction ambiante
(avertissement `outbox.repository.ts:41-43`).

---

## 4. Use cases orchestrant des transitions d'état

### 4.1 Use cases qui publient des événements (via outbox) — 5, tous API

| Use case | Entités | Transition / création | Événement(s) | Transaction |
|---|---|---|---|---|
| `CreateInvoiceUseCase` | `Invoice` | création (`DRAFT`) | `invoice.created` | **oui** |
| `CreateSubscriptionUseCase` | `Subscription` | création (`INCOMPLETE`) | `subscription.created` | **oui** |
| `RegisterUserUseCase` | `Tenant`, `User` | création, rôle `owner` si 1ᵉʳ | `user.registered` | **oui** |
| `CreateProjectUseCase` | `Project` | création | `project.created` | **oui** |
| `HandleStripeWebhookUseCase` | `Invoice`, `Subscription` | `Invoice → PAID/FAILED` ; `Subscription → ACTIVE/PAST_DUE/CANCELLED/INCOMPLETE` + périodes | `invoice.paid`, `invoice.failed`, `subscription.updated`, `subscription.deleted` | **oui** (1 par branche) |

### 4.2 Use cases orchestrant des transitions **sans** événement

| Use case | Entités | Transition | Invariants inline (candidats domaine) |
|---|---|---|---|
| `ToggleWorkflowStatusUseCase` | `Workflow` | `isActive ↔` (via repo `toggleActive`) | existence ; bascule |
| `UpdateUserRoleUseCase` | `User` | `role →` | acteur existe ; owner/admin requis ; **pas soi-même** ; admin ≠ owner ; admin ne donne pas owner |
| `RemoveUserUseCase` | `User` | suppression | acteur existe ; owner/admin ; pas soi-même ; admin ≠ owner ; **invariant manquant : dernier owner** |
| `InviteMemberUseCase` | `User` | — | acteur existe ; owner/admin ; cible existe ; pas soi-même |
| `TriggerWorkflowUseCase` | `Workflow` | — (lit `isActive`) | existence ; **workflow actif** ; **URL webhook SSRF-safe** |
| `ResolveTenantUseCase` | `Tenant` | création + expansion de slug (`-2`…`-20`) | normalisation domaine ; join par domaine d'abord ; anonymes jamais rejoints ; course 23505 ; bornée 20 |
| `CreateTenantUseCase` | `Tenant` | création | slug unique (via `findBySlug`) |
| `UpdateProjectUseCase` | `Project` | mutation attributs | existence ; slug unique si modifié |
| `DeleteProjectUseCase` | `Project` | suppression | existence |
| `CreateWorkflowUseCase` | `Workflow` | création (`isActive=true`) | **SSRF non vérifié ici** (incohérence avec `TriggerWorkflow`) |
| `RotateRefreshTokenUseCase` | `User` | token consommé | token valide ; `user.tenantId === token.tenantId` |
| `CreateTenantUseCase` | `Tenant` | création | slug unique |

### 4.3 Use cases de lecture (12) — aucun invariant métier
`ListProjects`, `ListInvoices`, `ListUsers`, `ListWorkflows`, `GetTenant`,
`GetProject`, `GetInvoice` ; analytics : `GetTenantMetrics`, `GetPlatformOverview`,
`GetTenantActivity`, `GetTenantTrends`. Dérive mineure : clamp
`Math.min(Math.max(limit,1),MAX)` dupliqué dans 4 listings → candidat VO
`PageParams`.

### 4.4 Search (4) — pas d'outbox, pas de transaction
`IndexEventUseCase` (dédup → enrich → upsert, rollback `unmark`),
`SearchUseCase` (validation + projection sans champs internes), `DeleteIndexedResourceUseCase`
(idempotent), `ReconcileIndexUseCase` (comparaison source/index, lag). Invariants
candidats : VO de requête (longueur ≥ 2, bornes `limit`/`from`), VO
`SearchResourceType`, `SearchDocument.isNewerThan()`.

---

## 5. Invariants implicites (à expliciter)

| Invariant | Aujourd'hui dans | Entité/VO cible | Testable |
|---|---|---|---|
| `amountCents > 0` | **nulle part** (manquant) | `Invoice` | oui |
| `planId` non vide | **nulle part** (manquant) | `Subscription` | oui |
| `eventType` valide + URL webhook sûre à la création | DTO / `TriggerWorkflow` seulement | `Workflow` | oui |
| Slug unique par tenant | use case + index DB | `Project` / `Tenant` | oui |
| `emailDomain` normalisé ; anti-fusion | use case | VO `EmailDomain` / Domain Service | oui |
| 1ᵉʳ utilisateur = `owner` | use case (`countByTenant`) | Domain Service tenant | oui |
| RBAC rôles (self, owner protégé, délégation) | use case | `User` / policy | oui |
| ≥ 1 owner par tenant | **nulle part** (manquant) | `Tenant` | oui |
| Transitions de statut facture autorisées | **nulle part** (aucune garde) | `Invoice` | oui |
| Transitions de statut abonnement autorisées | **nulle part** | `Subscription` | oui |
| `paidAt` cohérent avec le statut | use case (implicite) | `Invoice` | oui |
| `isActive` forcé à la création | repository | `Workflow` | oui |
| Dead-letter outbox (seuil attempts) | repository | `OutboxEntry` | oui |
| `tenantId` non vide (search) | entité | `SearchDocument` | **déjà fait** |
| `resourceType` valide (search) | use case / adapter | VO `SearchResourceType` | oui |

---

## 6. Événements à déplacer vers les entités

Cible : l'agrégat **collecte** ses `DomainEvent` lors d'un comportement
(`create`/transition), et le use case **flush** vers l'outbox **dans
`runInTransaction`** (port `DomainEventPublisher` conservé, atomicité préservée).

| Événement | Émis aujourd'hui par | Émetteur cible | Condition |
|---|---|---|---|
| `user.registered` | `RegisterUserUseCase` | `User` (factory/`register`) | création effective (pas l'idempotence) |
| `project.created` | `CreateProjectUseCase` | `Project.create` | création |
| `invoice.created` | `CreateInvoiceUseCase` | `Invoice.create` | création |
| `invoice.paid` | `HandleStripeWebhookUseCase` | `Invoice.markPaid()` | transition vers PAID |
| `invoice.failed` | `HandleStripeWebhookUseCase` | `Invoice.markFailed()` | transition vers FAILED |
| `subscription.created` | `CreateSubscriptionUseCase` | `Subscription.create` | création |
| `subscription.updated` | `HandleStripeWebhookUseCase` | `Subscription.updatePeriod()` / transition | changement d'état/période |
| `subscription.deleted` | `HandleStripeWebhookUseCase` | `Subscription.cancel()` (déclenché par suppression) | suppression |

> **Contrainte forte** : l'émission doit rester **hors ligne Redis** dans la
> transaction (l'audit BullMQ et les effets asynchrones restent hors transaction).
> Un agrégat ne doit **jamais** appeler un repository lui-même (résolution ambiante
> + dépendances circulaires).

---

## 7. Blast radius — modules et DI

### 7.1 Bindings centralisés
Tous les ports repositories API sont câblés **en un seul endroit** :
`infra/persistence/persistence.module.ts` (`@Global()`). **Réducteur** de blast
radius pour les signatures de repositories.

### 7.2 Factories de use cases — vecteur principal de churn
Les use cases sont **toujours** construits par `useFactory` (jamais `useClass`)
car `core/` est framework-free. **Toute modification du constructeur d'un use case
impose d'éditer le module (factory) ET le spec.** Les tests de câblage qui
**assertent les métadonnées DI** sont à surveiller :
- `apps/search/src/infra/workers/search-worker.module.spec.ts` (providers
  `METRICS_COLLECTOR`, `SEARCH_DEDUP_STORE`, `SEARCH_ENRICHER`, `IndexEventUseCase`) ;
- `apps/search/src/app.module.spec.ts` (`self:paramtypes` de `SearchReconcileProcessor`) ;
- `apps/api/src/infra/workers/worker.module.spec.ts` (providers audit/email) ;
- `apps/api/src/infra/queue/queue.module.spec.ts` (fanout + queue SEARCH).

### 7.3 Tests impactés par entité

| Entité | Specs use case | Specs repository/infra | e2e |
|---|---|---|---|
| `Tenant` | create-tenant, get-tenant, resolve-tenant | — | tenants, auth-isolation |
| `User` | register-user, list-users, update-user-role, remove-user, invite-member, rotate-refresh-token + auth.service | — | users, refresh-token, auth-isolation |
| `Project` | create/get/list/update/delete-project | — | projects, outbox |
| `Invoice` | create-invoice, get-invoice, list-invoices, handle-stripe-webhook | — | invoices, analytics |
| `Subscription` | create-subscription, handle-stripe-webhook | — | (indirect) |
| `Workflow` | create/list/toggle/trigger-workflow | n8n-workflow.processor | n8n |
| `OutboxEntry` | — | outbox.repository, outbox-relay.processor, outbox-publisher, transaction-manager | outbox |
| `SearchDocument` | index-event, reconcile-index, delete-indexed-resource, search | search-document.entity, elasticsearch-index.repository, search-indexer.processor, elasticsearch.module | search |

**32 fichiers de test API + 5 search** construisent des entités via
`Entity.create(...)` : une signature `create` non rétro-compatible casse ce volume
(voir §9 pour la mitigation).

**Tests qui asservissent le comportement repository** (casseront au refactor) :
`outbox.repository.spec` (`markProcessed`/`markRetry`/dead-letter),
`update-user-role.use-case.spec` (`updateRole`),
`handle-stripe-webhook.use-case.spec` (`updateStatus` ×4),
`toggle-workflow-status.use-case.spec` (`toggleActive`),
`n8n-workflow.processor.spec` (`findActiveByEventType`),
`outbox-relay.processor.spec` (`markProcessed`/`markRetry`).

---

## 8. Classification d'impact par entité

| Entité | Impact | Justification |
|---|---|---|
| **OutboxEntry** | **Fort** | logique d'état dans le repo (`markRetry`/dead-letter), couplage transactionnel critique, e2e bout-en-bout |
| **Invoice** | **Fort** | machine à 5 états, 3 événements, tx, 4 use cases + e2e |
| **Subscription** | **Fort** | machine à 4 états, 3 événements, tx |
| **Workflow** | **Fort** | logique métier dans le repo (`toggleActive`), 4 use cases |
| **User** | **Fort** | 6 use cases, RBAC, event, tx, forte couverture |
| **Project** | **Fort** *(limite moyen)* | 5 use cases, event, tx, mapping 23505 |
| **Tenant** | **Moyen** | 3 use cases, repo CRUD, pas d'event, pas de tx |
| **SearchDocument** | **Moyen** | déjà riche ; 4 use cases ; pas d'outbox |

---

## 9. Risques de régression par changement

1. **Atomicité outbox** — les 5 use cases publiant écrivent entité + `OutboxEntry`
   dans `runInTransaction`. Un déplacement d'émission vers l'entité doit **conserver
   ce contrat** (flush dans la tx, jamais d'appel file Redis dans l'entité).
2. **Résolution du manager ambiant** — tout `save(entity)` générique doit passer par
   `getActiveManager()` et **conserver le filtre `tenantId`** (les `findByStripeId`
   sont volontairement non scopés ; à ne pas répliquer).
3. **`findPending` sous transaction** — ouvre sa propre transaction ; un appel depuis
   un comportement d'entité en ambiance `runInTransaction` créerait un SAVEPOINT
   (perte du `SKIP LOCKED` effectif). Garder le claim hors comportement d'entité.
4. **Read-modify-write non atomique** — `toggleActive`, `updateRole`, `updateStatus`,
   `markRetry` font lecture puis écriture **sans `version`** (aucune colonne
   d'optimistic locking dans le schéma). Déplacer la logique dans l'entité **ne
   supprime pas** la race : `save(entity)` écrasera les écritures concurrentes
   (lost update). Décision requise (colonne `version` ou `UPDATE ... WHERE status = expected`).
5. **Transitions jusqu'ici sans garde** — `Invoice.updateStatus`/`Subscription.updateStatus`
   acceptent n'importe quelle cible. Ajouter des invariants **change le comportement
   observable** du webhook Stripe (ex. rejeu `paid` → `failed`). À décider
   explicitement et couvrir par tests.
6. **Relecture après update** — `invoice`/`subscription` lèvent un `Error` générique
   (pas un `DomainError`) si la ligne a disparu (incohérence à corriger au passage).
7. **Churn `create()`** — 37 fichiers de test construisent des entités. **Mitigation** :
   conserver `create()` rétro-compatible (surcharges/paramètres optionnels) et
   ajouter les comportements **en plus**, jamais en remplacement brutal.
8. **Churn DI** — modifier un constructeur de use case impose module (factory) + spec ;
   les specs de câblage qui assertent les métadonnées DI (search surtout) cassent.
9. **Mapping lossless** — les `toDomain`/`toEntity` API sont lossless (y compris
   `updatedAt`, `correlationId`, `attempts`) : base saine. `SearchEnricher` est
   volontairement partiel (PII).
10. **Port orphelin** — `PaymentGateway.createInvoice` n'est **jamais** appelé
    (`CreateInvoiceUseCase` ne contacte pas Stripe). À statuer pendant la
    migration facture (l'entité `Invoice` peut rester locale, mais l'absence
    d'invariant `amountCents > 0` est un risque).

---

## 10. Cartographie des dépendances entre entités

```
                          Tenant (racine d'isolation)
                              │ tenantId
        ┌─────────────┬───────┼────────────┬──────────────┐
        ▼             ▼       ▼            ▼              ▼
      User        Project  Invoice    Subscription   Workflow
        │             │       │            │              │
        └── user.registered  └ project.created            └ (aucun event)
                      │
                      ▼
              OutboxEntry (infra, porte TOUS les événements, tenantId)
                      │ fan-out
        ┌─────────────┼───────────────┐
        ▼             ▼               ▼
      events        n8n            search
                                     │
                                     ▼
                            SearchDocument (read-model dérivé
                            de User/Project/Invoice via events)
```

- **Aucune relation objet inter-entités** : les liens sont **logiques** via
  `tenantId` (pas de FK ni de navigation d'agrégat dans le code actuel).
- **Agrégat de fait** : `Tenant` est la frontière d'isolation commune ; chaque
  entité porte `tenantId`.
- **Agrégat candidat** : **Billing = `Invoice` + `Subscription`** (même tenant,
  même `stripeCustomerId`, mêmes transitions déclenchées par le webhook → une
  cohérence transactionnelle commune).
- **`OutboxEntry`** : agrégat **technique** transversal, ne dépend d'aucune autre
  entité (porte un `payload` opaque + `tenantId`).
- **`SearchDocument`** : **read-model** dérivé, jamais une source de vérité ; il
  consomme le fruit de l'outbox (via la file `search`).
- **Cycles** : aucun aujourd'hui ; la cible doit les éviter (une entité ne
  connaît aucune autre entité, seulement des IDs).

---

## 11. Recommandations de séquençage (simple → complexe)

| Ordre | Entité | Rationale |
|---|---|---|
| 1 | `Workflow` | gain anémique le plus net (logique dans le repo), surface réduite, pas d'outbox |
| 2 | `OutboxEntry` | logique d'état dans le repo, mais **couplage critique** → après stabilisation du socle |
| 3 | `Invoice` | machine à états + events, cœur du billing |
| 4 | `Subscription` | idem, cohérence avec `Invoice` (agrégat Billing) |
| 5 | `User` | RBAC + event, forte couverture |
| 6 | `Project` | events + unicité, proche de `Tenant` |
| 7 | `Tenant` | impact moyen, frontière d'isolation à ne pas fragiliser |
| 8 | `SearchDocument` | déjà riche, à aligner/normaliser en dernier |

Socle conditionnel (RDM-3) : base d'agrégat + collecte d'événements + VOs
minimaux, **framework-free**, sans sur-design.

---

## 12. Décisions à valider (gate)

1. **Q1 — Périmètre** : migration **API seule** ou **API + search** ?
2. **Q2 — Cible documentation « SKILLS »** : index racine (`.opencode/SKILLS.md`
   *inexistant*) **ou** skill dédiée `skills/rich-domain-model/SKILL.md` ?
3. **Q3 — Émission d'événements** : collecte dans l'agrégat + flush outbox par le
   use case **dans `runInTransaction`** (recommandé pour préserver l'atomicité) ?
4. **Q4 — Value Objects** : introduire des VOs (EmailDomain, SearchResourceType,
   PageParams…) **ou** uniquement des comportements d'entité ?
5. **Q5 — Agrégats** : regroupement **Billing = Invoice + Subscription** (et
   éventuellement `Tenant` comme racine) **ou** entités indépendantes ?

**Point de décision additionnel (§9.4)** : introduire ou non une colonne `version`
(optimistic locking) pour sécuriser les transitions read-modify-write.

---

> **Gate RDM-1** : aucune implémentation ne démarre avant validation de ce rapport
> **et** réponses à Q1–Q5. L'étape suivante est **RDM-2** (plan de migration
> détaillé, ordre simple → complexe), elle-même soumise à validation.
