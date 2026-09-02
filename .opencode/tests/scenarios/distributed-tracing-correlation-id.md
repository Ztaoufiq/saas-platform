# Scénario : Propagation du correlation ID dans BullMQ (distributed tracing)

## Contexte

- API démarrée.
- Redis disponible (`docker compose up -d redis`).

## Étapes

1. **HTTP entrypoint** : envoyer une requête avec ou sans header
   `x-correlation-id` vers un endpoint authentifié (ex. `GET /api/v1/projects`).
   Le middleware `CorrelationIdMiddleware` génère ou préserve l'ID et le
   propage dans l'`AsyncLocalStorage` contextuelle.

2. **Audit** : déclencher une action auditable (création d'un projet).
   Le `BullMqAuditGateway` lit le `CorrelationContext` et attache
   `correlationId` au job BullMQ s'il est présent.

3. **Event fan-out** : un event domaine (via outbox relay) est fan-out vers
   les files `events` et `n8n`. Le `BullMqEventFanout` attache le
   `correlationId` au job data des deux files.

4. **Consumer** : les processors `AuditProcessor`, `EventsProcessor`,
   `N8nWorkflowProcessor` et `EmailProcessor` lisent
   `job.data.correlationId` au début du `process()` et resement
   l'`AsyncLocalStorage` via `runWithCorrelationId` pour que les logs
   portent le même ID que la requête HTTP d'origine.

5. **Outbox relay** : le `OutboxRelayProcessor` reseed le contexte depuis
   `entry.correlationId` (source de vérité PostgreSQL) avant de fanouter,
   assurant la cohérence même en cas de redémarrage.

## Attendu

- Le header `x-correlation-id` est repris dans la réponse HTTP.
- Les logs de l'API (middleware HTTP, use cases) portent le même ID.
- Les logs des processors BullMQ portent le même ID.
- Le MongoDB audit log contient `correlationId` (champ optionnel).
- L'entrée outbox PostgreSQL contient `correlationId` (nullable).
- Absence de corrélation (requête sans header, jobs produits avant
  déploiement) : tous les champs sont simplement `null`/absents, aucun
  crash.

## Commandes

```bash
npm run test -w @saas/api        # 272 tests unitaires (dont propagation ALS)
npm run typecheck -w @saas/api   # typecheck strict
npm run lint -w @saas/api        # eslint (0 erreur)
```
