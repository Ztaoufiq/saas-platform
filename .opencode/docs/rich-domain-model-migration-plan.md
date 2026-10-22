# RDM-2 — Plan de migration incrémental Anemic → Rich Domain Model

> **Livrable de l'étape RDM-2** du plan « 🏛️ Rich Domain Model — DDD tactique »
> (`.opencode/TASKS.md`, 2026-10-13). Il s'appuie sur
> `.opencode/docs/rich-domain-model-audit.md` (RDM‑1, validé).
> **Ce document est un gate** : il doit être validé par l'utilisateur **avant toute
> implémentation** (RDM‑3 → RDM‑11).
> **Aucune modification de code** n'a été produite pour rédiger ce plan.

---

## 0. Décisions d'architecture retenues (gate RDM‑1)

| # | Décision | Conséquence |
|---|---|---|
| **Q1** | Périmètre = **API + search** | `SearchDocument` migré en **dernier** (RDM‑11) ; search est un read-model, faible risque |
| **Q2** | Cible « SKILLS » = **skill dédiée** `skills/rich-domain-model/SKILL.md` | `.opencode/SKILLS.md` inexistant → RDM‑D4 crée une skill |
| **Q3** | **Émission d'événements par l'agrégat** | l'agrégat collecte ses `DomainEvent` ; le use case **flush l'outbox dans `runInTransaction`** |
| **Q4** | **Socle minimal, pas de VOs superflus** | introduire un VO **seulement** là où un invariant le justifie (`EmailDomain`, `SearchResourceType`) |
| **Q5** | **Agrégat Billing = `Invoice` + `Subscription`** | les deux entités sont migrées en **un seul incrément** (RDM‑9 + RDM‑8) ; chacune garde son entité et son repository |
| bonus | Colonne `version` (optimistic locking) | **recommandée par entité** là où il y a des transitions concurrentes (Outbox, Invoice, Subscription, Workflow, User) — décision au cas par cas, migration dédiée |

### Interprétation concrète de Q5 (à valider au gate RDM‑2)

`Invoice` et `Subscription` forment une **frontière cohésive de facturation** migrée
d'un bloc (mêmes événements Stripe, même `stripeCustomerId`, même use case
`HandleStripeWebhook`). Elles **conservent deux entités et deux repositories**
(le merge en un objet unique casserait deux tables + deux ports pour un bénéfice
métier nul). Cette interprétation est réversible si vous préférez un vrai
`BillingAggregate` unique.

---

## 1. Le patron cible (commun à toutes les entités)

### 1.1 Trois responsabilités claires

| Zone | Responsabilité après migration |
|---|---|
| **Entité (`core/domain/`)** | comportements (transitions), invariants (`DomainError`), collecte des `DomainEvent`. Ne connaît **jamais** un repository (zéro dépendance circulaire). |
| **Repository (`infra/`)** | persistance : `save(entity)` + lectures/requêtes. **Plus de logique métier.** Résout l'`EntityManager` ambiant (`getActiveManager()`). |
| **Use case (`core/application/`)** | orchestration : **charger → muter → `save` → flush des événements** (dans `runInTransaction` si persistance + publication). |

### 1.2 Reconstitution vs création domaine (règle clé)

Pour **ne pas casser** les 37 tests qui construisent des entités via `Entity.create(...)`
et pour **ne pas ré-émettre** d'événements lors des lectures :

- `static create(props)` = **factory canonique conservée** (création **et**
  réhydratation) ; **n'émet aucun événement**. Les repositories continuent de
  l'utiliser dans `toDomain()`.
- **Factories de création domaine** explicites (émettent l'événement de création) :
  `User.register(...)`, `Project.open(...)`, `Invoice.register(...)`,
  `Subscription.subscribe(...)`. Utilisées **par les use cases**, pas par les repos.
- **Méthodes de transition** (émettent l'événement de transition) :
  `Invoice.markPaid()/markFailed()/cancel()`, `Subscription.activate()/markPastDue()/cancel()`,
  `Workflow.toggle()/activate()/deactivate()`, `User.changeRoleBy(...)`,
  `OutboxEntry.markProcessed()/recordFailure()`.

> Cette séparation **annule le churn** sur les tests existants : `create` reste
> identique, on **ajoute** des méthodes.

### 1.3 États mutables vs identité immuable

Les entités passent de « tout `readonly` » à :
- **identité immuable** : `id`, `tenantId`, `createdAt` restent `readonly` ;
- **état mutable** : `role`, `status`, `isActive`, `paidAt`, `attempts`,
  `lastError`, `processedAt`, `updatedAt` deviennent **modifiables** (retenu :
  mutation en place, cohérente avec les entités TypeORM, plutôt qu'immutabilité
  par copie qui augmenterait le churn).

### 1.4 Socle DDD minimal (RDM‑3) — `core/domain/aggregate-root.ts`

```ts
// core/domain/aggregate-root.ts — framework-free (aucun import Nest/TypeORM)
import type { DomainEvent } from './domain-event';

export abstract class AggregateRoot {
  private readonly events: DomainEvent[] = [];

  protected record(event: DomainEvent): void {
    this.events.push(event);
  }

  /** Retourne puis vide la file : à appeler une seule fois, après persistance. */
  pullDomainEvents(): DomainEvent[] {
    const drained = [...this.events];
    this.events.length = 0;
    return drained;
  }
}
```

Les entités étendent `AggregateRoot`. Aucun autre ajout (pas de base
« value object » lourde, pas de bus d'événements). `DomainEvent` et
`DOMAIN_EVENT_TYPES` existent déjà (`core/domain/domain-event.ts`) et ne changent pas.

### 1.5 Contrat de repository cible

```ts
// exemple : WorkflowRepository
findById(params: { tenantId: TenantId; id: WorkflowId }): Promise<Workflow | null>;
list(params: CursorParams): Promise<CursorPage<Workflow>>;
findActiveByEventType(params: { tenantId: TenantId; eventType: string }): Promise<Workflow[]>;
save(entity: Workflow): Promise<Workflow>;   // ← remplace create()/toggleActive()
```

`save(entity)` : insère si l'`id` n'existe pas, sinon met à jour **en filtrant par
`{ id, tenantId }`** (jamais par `id` seul — isolation multi-tenant). Retourne
l'entité persistée (avec `createdAt`/`updatedAt`).

### 1.6 Flush des événements (use case)

```ts
await this.transactionManager.runInTransaction(async () => {
  const invoice = Invoice.register({ tenantId, amountCents, currency });
  const saved = await this.invoiceRepository.save(invoice);
  for (const event of saved.pullDomainEvents()) {
    await this.domainEventPublisher.publish(event);   // → outbox, même tx
  }
});
// auditGateway.emit(...) reste HORS transaction
```

> Le port `DomainEventPublisher` et le pattern outbox **ne changent pas**. Seul
> l'**émetteur** change (entité au lieu du use case).

### 1.7 Conventions de commit (par couche, `rules/conventions.md` §10)

Pour chaque entité : `refactor(<domain>)` (entité) → `refactor(persistence)`
(repository) → `refactor(<module>)` (use case) → `test(<domain>)` →
`docs(opencode)` → `chore(tasks)`. Jamais un seul commit géant.

---

## 2. Ordre de migration retenu (simple → complexe)

| Étape | Tâche | Entité | Impact audit | Justification de l'ordre |
|---:|---|---|---|---|
| 0 | **RDM‑3** | socle DDD | — | primitives nécessaires à toutes les entités |
| 1 | **RDM‑7** | `Workflow` | fort | logique métier « volée » au domaine le plus net, surface réduite, **pas d'outbox** |
| 2 | **RDM‑10** | `OutboxEntry` | fort | machine d'état dans le repo ; traité tôt mais après le socle |
| 3 | **RDM‑9 + RDM‑8** | `Invoice` + `Subscription` (billing) | fort | machine à états + événements + outbox ; cohésifs (Q5) |
| 4 | **RDM‑6** | `User` | fort | RBAC + `user.registered` + tx |
| 5 | **RDM‑5** | `Project` | fort | `project.created` + tx + unicité slug |
| 6 | **RDM‑4** | `Tenant` | moyen | frontière d'isolation → à ne pas fragiliser |
| 7 | **RDM‑11** | `SearchDocument` | moyen | déjà partiellement riche ; read-model ; dernier (Q1) |

> Les **identifiants RDM‑x restent stables** (labels des tâches) ; seul **l'ordre
> d'exécution** est fixé ci‑dessus. Les tâches sont reclassées dans `TASKS.md`.

---

## 3. Détail par entité

### RDM‑3 — Socle DDD partagé

- **Ajouts** : `core/domain/aggregate-root.ts` (§1.4).
- **Modifications** : aucune entité n'étend encore le socle à cette étape (additif pur).
- **Tests** : `aggregate-root.spec.ts` (record/pull, vidage après drain).
- **Risques** : aucun (fichier additif). **Rien de plus** (anti sur-design, Q4).

---

### RDM‑7 — `Workflow`

**Entité** (`core/domain/workflow.entity.ts`) :
- étend `AggregateRoot` ; `isActive`, `updatedAt` deviennent mutables.
- méthodes : `activate()` (idempotent), `deactivate()`, `toggle()` (bascule),
  `assertTriggerable()` → `ForbiddenError('N8N_WORKFLOW', 'Workflow inactif')` si `!isActive`.
- `static create(props)` inchangé (réhydratation) ; `static register(props)` = `create` (aucun événement : Workflow n'émet pas d'événement domaine).

**Invariants** : `isActive` = vrai à la création ; trigger interdit si inactif.

**Repository** (`TypeOrmWorkflowRepository`) :
- **ajoute** `save(entity)` ;
- **retire** `toggleActive` (logique déplacée) ;
- `create` du port → remplacé par `save`.
- Port `WorkflowRepository` mis à jour.

**Use cases** :
- `ToggleWorkflowStatusUseCase` : `findById` → `workflow.toggle()` → `save` (supprime le **double** `findById` actuel) ; audit inchangé.
- `CreateWorkflowUseCase` : `Workflow.register(...)` → `save` ; audit inchangé.
- `TriggerWorkflowUseCase` : `workflow.assertTriggerable()` (remplace le if inline).

**Tests** : maj `toggle-workflow-status.use-case.spec` (assert `save`, plus `toggleActive`),
`create-workflow.use-case.spec` (assert `save`), `n8n-workflow.processor.spec`
(`findActiveByEventType` inchangé) ; **+** `workflow.entity.spec.ts`.

**Docs** : `rules/conventions.md` (patron d'entité, exemple Workflow avant/après).

**Risques** : idempotence du toggle (double appel) ; concurrence → *option* `version`.

---

### RDM‑10 — `OutboxEntry`  ⚠️ cœur de l'outbox

**Entité** (`core/domain/outbox-entry.entity.ts`) :
- étend `AggregateRoot` ; `status`, `attempts`, `lastError`, `processedAt` mutables.
- `create` inchangé (réhydratation + utilisé par `OutboxPublisher`).
- méthodes : `markProcessed(now = new Date())` ; `recordFailure(error, maxAttempts, now = new Date())`
  (incrémente `attempts`, bascule `FAILED` si `attempts >= maxAttempts`, sinon `PENDING`) ;
  `isEligible(maxAttempts)` (`PENDING && attempts < maxAttempts`).

**Invariants** : seuil de dead-letter ; cohérence `processedAt`/`lastError` par statut.

**Repository** (`TypeOrmOutboxRepository`) :
- **conserve** `save(entries)` (déjà présent) ;
- **retire** `markProcessed(id, tenantId)` et `markRetry(id, tenantId, error, maxAttempts)` ;
- **conserve** `findPending(limit, maxAttempts)` (claim `FOR UPDATE SKIP LOCKED` +
  filtre SQL — l'`EntityManager` transactionnel **reste hors** comportement d'entité).
- Port `OutboxRepository` mis à jour.

**Processor** (`OutboxRelayProcessor.relayEntry`) : après fan-out →
`entry.markProcessed()` / `entry.recordFailure(reason, maxAttempts)` puis
`outboxRepository.save([entry])`.

**Tests** : maj `outbox.repository.spec` (marques → `save`), `outbox-relay.processor.spec`
(assert mutation + `save`), `outbox-publisher.spec` (inchangé) ; **+** `outbox-entry.entity.spec.ts` ;
**e2e `outbox.e2e-spec.ts`** à rejouer en réel.

**Risques (maximaux)** : préservation de l'atomicité (`runInTransaction`) ;
incrément concurrent d'`attempts` ; **`findPending` ne doit jamais être appelé
depuis un comportement d'entité** (SAVEPOINT). → **`version` fortement recommandée ici**.

---

### RDM‑9 + RDM‑8 — `Invoice` + `Subscription` (billing)

**`Invoice`** :
- étend `AggregateRoot` ; `status`, `stripeInvoiceId`, `paidAt`, `updatedAt` mutables.
- `create` inchangé ; `static register(props)` = `create` + `record('invoice.created')`.
- invariants **nouveaux** : `amountCents > 0`, `currency` normalisée (défaut `usd`).
- transitions : `markPaid(stripeInvoiceId?, now)` → `PAID` + `paidAt` + `record('invoice.paid')` ;
  `markFailed(...)` → `FAILED` + `paidAt null` + `record('invoice.failed')` ; `cancel()`.
  **Transitions idempotentes** (rejeu Stripe at-least-once) : si déjà dans l'état cible → no-op sans événement.

**`Subscription`** :
- étend `AggregateRoot` ; `status`, périodes, `stripeSubscriptionId`, `stripeCustomerId`, `updatedAt` mutables.
- `create` inchangé ; `static subscribe(props)` = `create` + `record('subscription.created')`.
- transitions : `activate(start, end)` (`record('subscription.updated')`), `markPastDue()`,
  `cancel(now)` (`record('subscription.deleted')`), `updatePeriod(start, end)`.
- mapping **Stripe status → `SubscriptionStatus`** : fonction pure de domaine
  (`core/domain/subscription-status.mapper.ts`), retirée du use case.

**Repositories** : `save(entity)` remplace `create` + `updateStatus` (invoice & subscription) ;
`findByStripeId` (non tenant-scopé, **inchangé** car imposé par le webhook).

**Use cases** :
- `CreateInvoiceUseCase` : `Invoice.register(...)` → `save` → flush `invoice.created` **dans `runInTransaction`**.
- `CreateSubscriptionUseCase` : `Subscription.subscribe(...)` → `save` → flush `subscription.created`.
- `HandleStripeWebhookUseCase` : pour chaque branche, `findByStripeId` → mutation d'entité
  → `save` → flush, **dans une transaction par branche** (comportement préservé) ; le
  `statusMap` inline disparaît (mappé par le domaine).

**Tests** : maj `create-invoice.spec`, `create-subscription.spec`, `handle-stripe-webhook.spec`
(assert `save`/événements) ; **+** `invoice.entity.spec.ts`, `subscription.entity.spec.ts` ;
**e2e `invoices.e2e-spec.ts`** + scénario webhook (idempotence des rejeux).

**Risques** : l'ajout de gardes de transition **change le comportement observable**
du webhook (rejeu `paid`→`failed`) → décision explicite + tests ; `version` recommandée.

---

### RDM‑6 — `User`

**Entité** : étend `AggregateRoot` ; `role` mutable.
- `create` inchangé ; `static register(props)` = `create` + `record('user.registered')`.
- méthodes RBAC : `assertManageableBy(actor: User)` (owner/admin requis, pas soi-même,
  admin ≠ owner) ; `changeRoleBy(actor, newRole)` (admin ne peut pas promouvoir owner) —
  politiques jusqu'ici dans `UpdateUserRole`/`RemoveUser`/`InviteMember`.
- invariant manquant : **≥ 1 owner par tenant** — porté par un **Domain Service**
  (`core/domain/user-role-policy.ts`) qui consulte `countByTenant` (chargé par le use case),
  car il dépend de l'agrégat complet.

**Repository** : `save(entity)` remplace `create`/`updateRole` ; `findByEmail`,
`countByTenant`, `list`, `delete` inchangés.

**Use cases** : `RegisterUser` (1ᵉʳ user = owner via Domain Service), `UpdateUserRole`,
`RemoveUser`, `InviteMember` délèguent les règles RBAC à l'entité/au service.

**Événements** : `user.registered` émis par `User.register` → flush en tx.

**Tests** : maj `register-user`, `update-user-role`, `remove-user`, `invite-member`,
`auth.service.spec` ; **+** `user.entity.spec.ts`, `user-role-policy.spec.ts`.

**Risques** : ne pas altérer les messages d'erreur HTTP (mapping `HttpExceptionFilter`) ;
isolation tenant inchangée.

---

### RDM‑5 — `Project`

**Entité** : étend `AggregateRoot` ; `name`, `slug`, `description`, `updatedAt` mutables.
- `create` inchangé ; `static open(props)` = `create` + `record('project.created')`.
- méthodes : `rename(name)`, `changeSlug(slug)`, `updateDescription(description)`.

**Repository** : `save(entity)` remplace `create`/`update` ; **conserve** le mapping
`23505 → ConflictError` (contrainte d'agrégat rendue par l'index `(tenantId, slug)`).

**Use cases** : `CreateProject` (`Project.open` → `save` → flush `project.created` en tx),
`UpdateProject` (mutation + `save`), `DeleteProject`.

**Tests** : maj `create-project`, `update-project`, `delete-project`, `get-project`, `list-projects` ;
**+** `project.entity.spec.ts` ; e2e `projects.e2e-spec.ts`.

**Risques** : unicité de slug = contrainte **d'agrégat externe** (DB) → la garde applicative
reste (via index), pas dans l'entité seule.

---

### RDM‑4 — `Tenant`

**Entité** : `Tenant` reste quasi-identitaire. VO `EmailDomain`
(`core/domain/email-domain.ts` : `trim().toLowerCase()`, `'' → null`, validation de forme).
- méthode `assertJoinableByDomain(emailDomain)` (rejoint seulement si domaine connu et égal).

**Domain Service** `TenantResolver` (`core/domain/tenant-resolver.ts`, framework-free) :
- décide `join by domain` → `join by slug` si domaine identique → sinon nouveau slug suffixé
  (`-2`…`-20`) ; gère la course `23505` (relecture domaine puis slug) **sans import framework**
  (le use case conserve l'accès repository).

**Repository** : `save(entity)` remplace `create` ; `findBySlug`/`findByEmailDomain` inchangés.

**Use cases** : `ResolveTenantUseCase` délègue la décision au Domain Service ; normalisation via VO.

**Événements** : aucun.

**Tests** : maj `resolve-tenant.spec`, `create-tenant.spec`, `get-tenant.spec` ;
**+** `email-domain.spec.ts`, `tenant-resolver.spec.ts` ; e2e `auth-isolation.e2e-spec.ts`.

**Risques** : **frontière d'isolation multi-tenant** — comportement strictement identique
(SEC‑1), aucune régression tolérée ; tests de non-régression renforcés.

---

### RDM‑11 — `SearchDocument` (search)

**Entité** (`apps/search/src/core/domain/`) : déjà partiellement riche.
- ajoute `isNewerThan(other)` (comparaison `updatedAt`) ; `create` inchangé.
- VO `SearchResourceType` (validation `SEARCH_RESOURCE_TYPES`) et VO `SearchQuery`
  (longueur ≥ 2, bornes `limit` 1..100, `from` ≥ 0 ≤ `MAX_SEARCH_FROM`).

**Use cases** : `ReconcileIndexUseCase` utilise `isNewerThan` ;
`SearchUseCase`/`DeleteIndexedResourceUseCase` utilisent les VOs.

**Repositories** : adaptateurs ES inchangés (le `resourceKey()` reste dans l'entité).

**Tests** : maj `reconcile-index`, `search`, `delete-indexed-resource`, `index-event` ;
**+** VOs specs.

**Risques** : faibles ; ne pas modifier le contrat HTTP `GET /search`.

---

## 4. Documentation (RDM‑D1 → RDM‑D4)

| Tâche | Fichier(s) | Contenu | État |
|---|---|---|---|
| **RDM‑D1** | `rules/architecture.md` | section « Rich Domain Model / DDD tactique » (agrégats, invariants, événements d'entité, frontière `core/`) | ✅ livré (2026-10-16) + renvoi croisé vers `conventions.md` §11 |
| **RDM‑D2** | `rules/conventions.md` | patron d'entité (comportement + invariants + événements) + exemples avant/après (Workflow) | ✅ livré (2026-10-22) — §11 + §2 réaligné |
| **RDM‑D3** | `context.md` + `cheatsheet.md` | mention du DDD tactique dans l'état/architecture | 🟡 partiel — `context.md` ✅, `cheatsheet.md` restant |
| **RDM‑D4** | **`skills/rich-domain-model/SKILL.md`** (Q2) | skill : DDD, Rich Domain Model, Aggregate, Value Object, Invariant, Domain Event | ⬜ à faire |

---

## 5. Gates et Definition of Done

**Gates** : ① validation de ce plan (RDM‑2) ; ② **feu vert avant chaque entité**.
Chaque incrément suit le patron RDM (`TASKS.md`, l.181‑185) :

1. behavior methods dans l'entité ; ② invariants (`DomainError`) ;
2. émission `DomainEvent` (si applicable) ; ④ repository `save(entity)` (logique retirée) ;
3. use case charger→muter→`save`(+ flush en tx) ; ⑥ maj tests existants ;
4. nouveaux tests invariants/transitions ; ⑧ **tous les tests verts** (unit + e2e + lint + typecheck) avant l'entité suivante.

**DoD global** : pipeline codegen → reviewer → tester **VERT** ; mise à jour
`TASKS.md` (case `[x]`, journal, stats, bandeau) ; contextes `.opencode/` rafraîchis ;
**commit par couche**.

---

> **Gate RDM‑2** : aucune implémentation ne démarre avant validation de ce plan
> (+ confirmation de l'interprétation Q5 et du renfort `version`). L'étape suivante
> est **RDM‑3** (socle), puis **RDM‑7** (`Workflow`).
