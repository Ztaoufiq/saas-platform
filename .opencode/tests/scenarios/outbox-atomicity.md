# Scénario : Atomicité transactionnelle entité + outbox

## Contexte

- Postgres + Redis disponibles (`docker compose up -d postgres redis`).
- API démarre avec le port `TRANSACTION_MANAGER`
  (`TypeOrmTransactionManager`, implémentation TypeORM).
- L'`OutboxPublisher` écrit ses entrées dans la table `outbox` en participant
  à la transaction ambiante quand un use case en a ouvert une.

## Étapes

1. Invoquer un use case qui persiste une entité **et** publie un événement
   (ex. `POST /api/v1/projects` → `project.created`,
   `POST /api/v1/invoices` → `invoice.created`, enregistrement utilisateur →
   `user.registered`, webhook Stripe `invoice.payment_succeeded` →
   `invoice.paid`).
2. Le use case enveloppe `persist(entity)` + `publish(event)` dans
   `transactionManager.runInTransaction(fn)`.
3. `TypeOrmTransactionManager` ouvre un QueryRunner dédié, démarre la
   transaction et pose son `EntityManager` ambiant.
4. Les repositories (entité + outbox) résolvent le manager ambiant : ils
   écrivent donc dans la **même** transaction.
5. Commit : entité et outbox sont commitées ensemble. En cas d'erreur dans le
   callback, rollback des deux.

## Attendu

- Il n'existe plus de fenêtre où l'entité est commitée sans son OutboxEntry.
- Si le callback lève, ni l'entité ni l'outbox ne sont persistées.
- L'`auditGateway.emit` (BullMQ `audit`) reste hors transaction.
- L'isolation multi-tenant est préservée : chaque entité et chaque
  OutboxEntry porte son `tenantId` (la transaction ne modifie pas ce filtrage).

## Vérification

```bash
npm run test -w @saas/api -- transaction-manager outbox.repository
# e2e (nécessite Docker) :
docker compose up -d postgres redis && npm run test:e2e -w @saas/api -- outbox
```

## Commandes d'inspection

```bash
docker compose exec postgres psql -U saas -d saas -c "SELECT \"id\", \"tenantId\", \"type\", \"status\" FROM outbox ORDER BY \"createdAt\";"
```
