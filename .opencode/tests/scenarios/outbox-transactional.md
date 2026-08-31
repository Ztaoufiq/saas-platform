# Scénario : Outbox transactionnelle (événements durables)

## Contexte

- Postgres + Redis disponibles (`docker compose up -d postgres redis`).
- L'API démarre avec le relayer outbox (queue BullMQ `outbox`).
- Table `outbox` créée (migration `1700000000004-AddOutboxTable.ts`).

## Étapes

1. Créer un projet (endpoint `POST /api/v1/projects`) : le use case
   `CreateProjectUseCase` appelle `DomainEventPublisher.publish`, qui écrit
   désormais une **OutboxEntry PENDING** dans la table `outbox` (source de
   vérité) au lieu de publier directement sur Redis.
2. L'`OutboxRelayProcessor` (queue `outbox`, self-rescheduling) lit les
   entrées PENDING, fait le fan-out vers `events` + `n8n`, puis marque
   l'entrée `PROCESSED`.
3. Politique de succès/retry :
   - Livraison considérée réussie si au moins la file canonique `events`
     (`QUEUES.EVENTS`) figure dans `PublishResult.deliveredQueues`
     (`markProcessed`).
   - Sinon, `markRetry` incrémente `attempts` ; si `attempts >= maxAttempts`
     (défaut 5), l'entrée passe `FAILED` (dead-letter), sinon elle reste
     `PENDING` et est rejouée.
4. Réclamation multi-instance : `findPending(limit, maxAttempts)` filtre
   `status = PENDING AND attempts < maxAttempts` et verrouille atomiquement
   les lignes via `FOR UPDATE SKIP LOCKED`, afin que plusieurs instances de la
   queue `outbox` ne traitent pas deux fois la même entrée.

```bash
# inspecter les entrées outbox
docker compose exec postgres psql -U saas -d saas -c "SELECT \"id\", \"tenantId\", \"type\", \"status\", \"occurredAt\" FROM outbox;"
# inspecter la file events
docker compose exec redis redis-cli LLEN bull:events:waiting
```

## Attendu

- Toute création réelle écrit une OutboxEntry (jamais sur branche
  « email déjà pris » ou `ConflictError`).
- L'isolation multi-tenant est respectée : chaque entrée porte un `tenantId`
  et les opérations par id filtrent par `tenantId`.
- Chaque événement publié porte le `tenantId` et un payload minimal non
  sensible.
- En cas de crash après commit DB mais avant fan-out, l'événement n'est pas
  perdu : il reste PENDING et est rejoué.

## Commandes

```bash
npm run test -w @saas/api          # tests unitaires (publisher, relayer, repo outbox)
docker compose exec redis redis-cli LLEN bull:events:waiting
```

## Limite connue

L'insertion de l'OutboxEntry n'est pas encore dans la **même transaction**
que l'entité métier (persistance best-effort après commit). Vraie atomicité à
venir via un `TransactionManager` / outbox pattern complet.
