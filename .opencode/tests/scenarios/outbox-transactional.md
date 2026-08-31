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

## Atomicité transactionnelle

L'écriture de l'entité métier et l'insertion de l'OutboxEntry sont désormais
**atomiques** via le port `TransactionManager` (`TRANSACTION_MANAGER`) :

- Les use cases qui persistent **et** publient un événement (`RegisterUser`,
  `CreateProject`, `CreateInvoice`, `HandleStripeWebhook` → `invoice.paid`)
  exécutent leurs deux écritures dans `runInTransaction(async () => { ... })`.
- Implémentation infra (TypeORM) : `TypeOrmTransactionManager` ouvre un
  `QueryRunner` dédié, démarre une transaction et expose son `EntityManager`
  de façon **ambiante** via `AsyncLocalStorage`
  (`TransactionContextStorage`). Les repositories (entités et outbox)
  résolvent le manager courant : en transaction ils partagent le même
  QueryRunner, sinon ils tombent sur leur repository par défaut.
- Résultat : soit l'entité **ET** l'outbox sont commitées, soit aucune. La
  fenêtre de crash entre les deux écritures disparaît.

Effets de bord asynchrones : l'`auditGateway.emit` (file BullMQ `audit`)
reste **hors** transaction SQL (effet de bord asynchrone best-effort) ;
seule l'écriture outbox partage la transaction avec l'entité.
