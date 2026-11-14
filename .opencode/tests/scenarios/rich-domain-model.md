# Scénario : Rich Domain Model (socle `AggregateRoot` + entités `Workflow`, `OutboxEntry`, `Invoice` et `Subscription`)

## Contexte

- Domaine en cours de migration vers un **Rich Domain Model** (DDD tactique) :
  les entités portent comportements + invariants, les repositories exposent
  `save(entity)`.
- `apps/api/src/core/domain/` reste **framework-free** (ni NestJS ni TypeORM).
- Le contrat HTTP des routes n8n est inchangé.
- RDM-3 (socle `AggregateRoot`), RDM-7 (entité `Workflow` riche) puis RDM-10
  (entité `OutboxEntry` riche) ont été livrés.

## Étapes

### Socle + `Workflow` (RDM-3 / RDM-7)

1. Vérifier le socle : `AggregateRoot.record()` bufferise un `DomainEvent`,
   `pullDomainEvents()` le retourne puis vide le buffer.
2. Vérifier les invariants de `Workflow` :
   - `create()` applique les défauts (`isActive=true`, `version=1`,
     `createdAt`/`updatedAt` définis, `id` généré si absent).
   - `activate()` / `deactivate()` sont idempotents et avancent `updatedAt`
     uniquement en cas de changement d'état.
   - `toggle()` bascule dans les deux sens.
   - `assertTriggerable()` laisse passer un workflow actif et lève
     `ForbiddenError` (`Workflow is inactive`) sinon.
   - `Workflow` n'émet **aucun** événement domaine (`pullDomainEvents()`
     renvoie `[]`).
3. Vérifier le repository `TypeOrmWorkflowRepository` : `save()` fait un
   **insert quand `version === 0`**, sinon un **update optimiste explicite**
   (`WHERE id + tenantId + version`, écriture de `version + 1` ; `affected === 0`
   → `ConflictError('WORKFLOW', 'modification concurrente détectée')`) ;
   `findById`/`list`/`findActiveByEventType` filtrent par `tenantId`.
4. Vérifier les use cases : `CreateWorkflowUseCase` construit l'entité puis
   `save` ; `ToggleWorkflowStatusUseCase` charge **une fois**, mute
   (`workflow.toggle()`), `save`, puis audit ; `TriggerWorkflowUseCase`
   appelle `workflow.assertTriggerable()` et conserve la garde SSRF.
5. Appliquer la migration `AddWorkflowVersion1700000000008` (colonne
   `workflows.version`, défaut `1`).
6. Non-régression HTTP : `POST`/`GET`/`PATCH toggle`/`POST trigger` inchangés.

### `OutboxEntry` (RDM-10)

7. Vérifier l'agrégat `OutboxEntry extends AggregateRoot` (`create()` reste
   rétrocompatible) :
   - défauts : `status='PENDING'`, `attempts=0`, `lastError=null`,
     `processedAt=null`, `maxAttempts=5`, `version=0` ;
   - `markProcessed()` : `→ PROCESSED`, `processedAt` horodaté, `lastError`
     effacé, `updatedAt` avancé ; **idempotent** si déjà `PROCESSED` ;
   - `recordFailure(reason, maxAttempts)` : `attempts+1`, `lastError` borné à
     500 caractères (`'delivery failed'` par défaut), reste `PENDING` sous le
     seuil, bascule `DEAD_LETTER` au seuil ;
   - `isEligible(maxAttempts)` : vrai seulement si `PENDING && attempts < max` ;
   - aucun événement domaine (`pullDomainEvents() === []`).
8. Vérifier le repository `TypeOrmOutboxRepository` :
   - `save(entity)` **optimiste** : insert si `version === 0` (écrit `version 1`),
     sinon `UPDATE ... WHERE id + tenantId + version` + `version + 1` ;
     `affected === 0` → `ConflictError('OUTBOX', 'modification concurrente détectée')` ;
   - `save(entries[])` (publisher) conserve le contrat et persiste en `version 1` ;
   - `markProcessed`/`markRetry` chargent l'agrégat, appliquent le comportement
     du domaine puis persistent (le processor garde son contrat) ;
   - `findPending` inchangé (`PENDING` + `attempts < maxAttempts`, `FOR UPDATE
     SKIP LOCKED`).
9. Appliquer la migration `AddOutboxVersionAndUpdatedAt1700000000009`
   (colonnes `outbox.version` défaut `1` et `outbox.updatedAt` défaut `now()`).
10. Non-régression outbox : `project.created` → `OutboxEntry PENDING` → relay →
    `PROCESSED` → event sur `events` + `n8n` (e2e `outbox.e2e-spec.ts`).

### `Invoice` + `Subscription` (RDM-9 / RDM-8)

11. Vérifier l'agrégat `Invoice extends AggregateRoot` :
    - `create()` : **réhydratation tolérante** (aucun throw), `currency`
      normalisée (`trim().toLowerCase()`, défaut `usd`), `version=0`,
      `updatedAt` défaut `createdAt` ;
    - `register()` : invariant `amountCents` entier `> 0` (`INVOICE.INVALID`),
      puis `create` + `record('invoice.created')`
      (`{ invoiceId, amountCents, currency }`), génère l'`id` si absent ;
    - `markPaid(stripeInvoiceId, now)` : `PAID` + `stripeInvoiceId` + `paidAt` +
      `record('invoice.paid')` ; **idempotent** (déjà `PAID` → no-op sans event) ;
    - `markFailed(stripeInvoiceId, now)` : `FAILED`, `paidAt=null`, record
      `invoice.failed` ; idempotent si déjà `FAILED` ;
    - `cancel()` : `CANCELLED`, **aucun** événement.
12. Vérifier l'agrégat `Subscription extends AggregateRoot` :
    - `subscribe()` : invariant `planId` non vide (`SUBSCRIPTION.INVALID`) puis
      émet `subscription.created` ; `create()` reste permissif (réhydratation
      tolérante) ;
    - `activate`/`markPastDue`/`markIncomplete(start, end)` : no-op si statut et
      périodes identiques, sinon `SUBSCRIPTION_UPDATED` (un renouvellement —
      même statut, périodes différentes — émet) ;
    - `cancel()` : `CANCELLED` + périodes `null` + `SUBSCRIPTION_DELETED`.
13. Vérifier le mapper `mapStripeSubscriptionStatus` (fonction pure) :
    `active→ACTIVE`, `past_due→PAST_DUE`, `cancelled`/`canceled→CANCELLED`,
    sinon `INCOMPLETE` ; le `statusMap` inline disparaît du use case.
14. Vérifier les repositories (`TypeOrmInvoiceRepository` /
    `TypeOrmSubscriptionRepository`) : `save(entity)` insert si `version===0`
    (écrit `version 1`), sinon `UPDATE ... WHERE id + tenantId + version` +
    `version + 1` ; `affected === 0` → `ConflictError('INVOICE'|'SUBSCRIPTION',
    'modification concurrente détectée')` ; reload `findOne` tenant-scopé ;
    absent → `InvoiceNotFoundError` / `SubscriptionNotFoundError`.
    `findByStripeId` reste **non** tenant-scopé (contrat webhook).
15. Vérifier les use cases : `CreateInvoiceUseCase`/`CreateSubscriptionUseCase`
    construisent l'agrégat via `register`/`subscribe`, `save`, puis
    `publishRecordedEvents(agrégat, publisher)` **depuis l'instance mutée** (le
    `save` retourne une instance rehydratée dont le buffer est vide) ;
    `HandleStripeWebhookUseCase` mute l'agrégat chargé puis `save` + flush par
    branche (une transaction par branche).
16. Vérifier l'**idempotence du rejeu** : `invoice.payment_succeeded` sur une
    facture déjà `PAID` → `save` appelé mais **aucun** `publish`.
17. Appliquer la migration `AddBillingVersions1700000000010` (colonnes
    `invoices.version` et `subscriptions.version`, défaut `1`).
18. Non-régression HTTP : `POST /billing/invoices`, `POST /billing/subscriptions`,
    `GET /billing/invoices` (pagination curseur) inchangés — les réponses sont
    **projetées** via `toInvoiceResponseDto`/`toSubscriptionResponseDto` et
    n'exposent **jamais** `version` ni `domainEvents` (champs internes de
    l'agrégat) ; `SUBSCRIBE.NOT_FOUND`/`SUBSCRIPTION.NOT_FOUND` → HTTP 404.


## Attendu

- `core/domain/aggregate-root.ts` et `core/domain/workflow.entity.ts`
  n'importent ni NestJS ni TypeORM.
- `WorkflowRepository` expose `findById`, `list`, `save`,
  `findActiveByEventType` (plus de `create`/`toggleActive`).
- Isolation multi-tenant : toutes les lectures filtrent par `tenantId`.
- Trigger d'un workflow inactif : `403 N8N_WORKFLOW.FORBIDDEN` avec le message
  `Workflow is inactive` (message inchangé).
- Conflit de version optimiste : `409 WORKFLOW.CONFLICT` (criteria
  `id + tenantId + version`, `affected === 0`).
- `core/domain/outbox-entry.entity.ts` n'importe ni NestJS ni TypeORM et
  `OutboxEntry` porte la machine d'état de livraison (`markProcessed`/
  `recordFailure`/`isEligible`) sans émettre d'événement domaine.
- `OutboxRepository` garde `save(entries)`, `findPending`, `markProcessed`,
  `markRetry` (contrat du relay préservé) et ajoute `save(entity)` optimiste ;
  le `TransactionManager` ambiant reste résolu hors du comportement d'entité.
- Conflit de version optimiste outbox : `OUTBOX.CONFLICT` (criteria
  `id + tenantId + version`, `affected === 0`, fail-closed).
- Dead-letter : `attempts >= maxAttempts` → `status = DEAD_LETTER`.
- `Invoice`/`Subscription` étendent `AggregateRoot` et émettent leurs événements
  (`invoice.created/paid/failed`, `subscription.created/updated/deleted`) depuis
  l'agrégat ; le flush outbox part de **l'instance mutée**, dans
  `runInTransaction` (audit BullMQ hors transaction).
- `InvoiceRepository`/`SubscriptionRepository` exposent `save(entity)` (plus de
  `create`/`updateStatus`) ; toute écriture optimiste inclut
  `id + tenantId + version` (fail-closed : `INVOICE.CONFLICT` /
  `SUBSCRIPTION.CONFLICT`), `findByStripeId` reste non tenant-scopé.
- Transitions Stripe **idempotentes** : un rejeu ne ré-émet pas d'événement
  (mais `save` est appelé) ; le renouvellement (périodes modifiées) émet.

### `User` (RDM-6)

19. Vérifier l'agrégat `User extends AggregateRoot` :
    - `create()` réhydrate sans émettre d'événement (`version=0` par défaut,
      `updatedAt` défaut `createdAt`, `id` généré si absent) ;
    - `register()` émet `user.registered` avec le payload exact
      `{ userId, email, role }` ;
    - `changeRoleBy()` applique le RBAC (owner/admin, pas soi-même, admin ne
      touche ni un owner ni n'attribue `owner`), est **idempotent** (même rôle
      → aucun bump `updatedAt`) ;
    - `assertCanBeRemovedBy` / `assertCanBeInvitedBy` conservent les messages
      FR historiques et le code `User.FORBIDDEN`.
20. Vérifier `UserRolePolicy` : `resolveRegistrationRole(0) = owner`, sinon
    `member` ; `assertCanDemote` / `assertCanRemove` refusent le dernier owner
    (« Impossible de retirer le dernier owner du tenant »), autorisent dès
    2 owners et pour une cible non owner.
21. Vérifier le repository `TypeOrmUserRepository` :
    - `save()` insert si `version === 0` (écrit `version 1`), sinon
      `UPDATE ... WHERE id + tenantId + version` + `version + 1` ; `affected
      === 0` → `ConflictError('USER', 'modification concurrente détectée')`
      (aucun identifiant dans le message) ; reload tenant-scopé absent →
      `NotFoundError` ;
    - `findById`, `findByEmail`, `delete`, `countByTenant`,
      `countOwnersByTenant` filtrent par `tenantId`.
22. Vérifier les use cases : `RegisterUserUseCase` (1er user owner, suivants
    member, email existant → retour sans `save` ni événement, flush outbox dans
    `runInTransaction`) ; `UpdateUserRoleUseCase` (charger → muter → `save`,
    même rôle → pas de `save`, dernier owner → `User.FORBIDDEN`) ;
    `RemoveUserUseCase` (dernier owner → refus) ; `InviteMemberUseCase`.
23. Vérifier la projection HTTP : `toUserResponseDto` et les routes
    `GET /users`, `PATCH /users/:id`, `POST /users/:id/invite` n'exposent
    jamais `version`, `updatedAt` ni `domainEvents`.
24. Appliquer la migration `AddUserVersionAndUpdatedAt1700000000011`
    (`users.version` défaut `1`, `users.updatedAt` défaut `now()`), `down`
    supprimant les colonnes en ordre inverse.

### `Project` (RDM-5)

25. Vérifier l'agrégat `Project extends AggregateRoot` :
    - `create()` réhydrate sans émettre d'événement (`version=0` par défaut,
      `updatedAt` défaut `createdAt`, `id` généré si absent) ;
    - `open()` émet `project.created` avec le payload exact
      `{ projectId, name, slug }` ;
    - `rename` / `changeSlug` / `updateDescription` sont **idempotents** (même
      valeur → aucun bump `updatedAt`) et n'émettent aucun événement.
26. Vérifier le repository `TypeOrmProjectRepository` :
    - `save()` insert si `version === 0` (écrit `version 1`), sinon
      `UPDATE ... WHERE id + tenantId + version` + `version + 1` ; `affected
      === 0` → `ConflictError('PROJECT', 'modification concurrente détectée')`
      (aucun identifiant dans le message) ; reload tenant-scopé absent →
      `NotFoundError` ;
    - violation unique `23505` (insert/update) → `ConflictError('Project',
      'slug "<slug>" déjà utilisé dans ce tenant')` ; `22P02` en lecture →
      `BadRequestException` ;
    - `findById`, `findBySlug`, `list`, `delete` filtrent par `tenantId`.
27. Vérifier les use cases : `CreateProjectUseCase` pré-vérifie le slug puis
    `Project.open` → `save` → `publishRecordedEvents` dans la transaction
    (audit hors transaction) ; `UpdateProjectUseCase` charge → pré-vérifie le
    slug seulement s'il change → mute via les méthodes → `save` **uniquement**
    si une valeur a changé (sinon retour de l'entité sans écriture).
28. Vérifier la projection HTTP : `toProjectResponseDto` expose
    `{ id, tenantId, name, slug, description, createdAt, updatedAt }` et jamais
    `version` ni `domainEvents` ; `POST`/`GET`/`PATCH`/`DELETE` conservent
    201/200/200/204 et les guards/`ParseUUIDPipe`.
29. Appliquer la migration `AddProjectVersion1700000000012`
    (`projects.version` défaut `1`), `down` supprimant la colonne.

## Commandes

```bash
npm run typecheck -w @saas/api
npm run lint -w @saas/api
npm test -w @saas/api
node apps/api/scripts/migrate.js run          # puis 1700000000008 … 1700000000011
cd apps/api && npx jest --config ./test/jest-e2e.json test/users.e2e-spec.ts
cd apps/api && npx jest --config ./test/jest-e2e.json test/n8n.e2e-spec.ts
cd apps/api && npx jest --config ./test/jest-e2e.json test/outbox.e2e-spec.ts
cd apps/api && npx jest --config ./test/jest-e2e.json test/invoices.e2e-spec.ts
cd apps/api && npx jest --config ./test/jest-e2e.json test/projects.e2e-spec.ts
```
