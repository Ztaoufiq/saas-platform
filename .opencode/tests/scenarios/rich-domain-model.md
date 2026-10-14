# Scénario : Rich Domain Model (socle `AggregateRoot` + entité `Workflow`)

## Contexte

- Domaine en cours de migration vers un **Rich Domain Model** (DDD tactique) :
  les entités portent comportements + invariants, les repositories exposent
  `save(entity)`.
- `apps/api/src/core/domain/` reste **framework-free** (ni NestJS ni TypeORM).
- Le contrat HTTP des routes n8n est inchangé.
- RDM-3 (socle `AggregateRoot`) puis RDM-7 (entité `Workflow` riche) ont été
  livrés.

## Étapes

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

## Commandes

```bash
npm run typecheck -w @saas/api
npm run lint -w @saas/api
npm test -w @saas/api
node apps/api/scripts/migrate.js run          # appliquer AddWorkflowVersion1700000000008
cd apps/api && npx jest --config ./test/jest-e2e.json test/n8n.e2e-spec.ts
```
