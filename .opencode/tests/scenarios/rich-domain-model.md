# Scénario : Rich Domain Model (socle `AggregateRoot` + entités `Workflow` et `OutboxEntry`)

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

## Commandes

```bash
npm run typecheck -w @saas/api
npm run lint -w @saas/api
npm test -w @saas/api
node apps/api/scripts/migrate.js run          # appliquer 1700000000008 puis 1700000000009
cd apps/api && npx jest --config ./test/jest-e2e.json test/n8n.e2e-spec.ts
cd apps/api && npx jest --config ./test/jest-e2e.json test/outbox.e2e-spec.ts
```
