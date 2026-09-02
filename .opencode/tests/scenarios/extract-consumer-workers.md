# Scénario : Extraction des workers « audit » et « email »

## Contexte

- Redis + PostgreSQL + MongoDB disponibles (`docker compose up -d`).
- Monorepo `apps/api` : BullMQ, processors `AuditProcessor`/`EmailProcessor`.

## Objectif

Lancer les workers `audit` et `email` dans un **process dédié**
(`npm run start:worker`) tandis que l'API HTTP continue d'**enqueuser**
(gateways `EMAIL_QUEUE` / `AUDIT_GATEWAY`), puis désactiver la consommation
interne via `WORKERS_ENABLED=false`.

## Étapes

### 1. Comportement par défaut (monolithe intact)

1. Démarrer l'API sans `WORKERS_ENABLED` défini :
   ```bash
   npm run dev -w @saas/api
   ```
2. Publier un job `audit` et un job `email`.
3. Vérifier qu'ils sont consommés dans l'API HTTP (logs `AuditProcessor`
   / `EmailProcessor`).

### 2. Process worker dédié

1. Construire puis démarrer le worker :
   ```bash
   npm run build -w @saas/api
   npm run start:worker -w @saas/api
   ```
2. Vérifier le log de cycle de vie :
   ```
   [WorkerLifecycleLogger] { message: 'Worker started — consuming queues',
     workers: [{ name: 'AuditProcessor', queue: 'audit' },
               { name: 'EmailProcessor', queue: 'email' }] }
   ```
3. Publier des jobs `audit`/`email` ; vérifier qu'ils sont consommés par le
   process worker et non par l'API.
4. Arrêt propre : envoyer `SIGTERM`/`SIGINT` au process, vérifier
   « Received SIGTERM... » puis « Worker closed gracefully ».

### 3. Bascule de production

1. Configurer `WORKERS_ENABLED=false` sur l'API HTTP (redémarrer).
2. Vérifier qu'aucun `AuditProcessor`/`EmailProcessor` ne démarre dans l'API
   (le `DisabledConsumerWorker` est injecté à la place, jamais un WorkerHost).
3. L'API continue d'enqueuser (les gateways restent fournis).
4. Le process `start:worker` dédié consomme les deux files.
5. Les autres workers (`Events`, `N8N`, `OutboxRelay`) restent actifs dans l'API.

## Attendu

- `WORKERS_ENABLED` absent/`true` → maintenir le comportement monolithe.
- `WORKERS_ENABLED=false` → seule la consommation audit/email est déléguée.
- Aucun changement du comportement des processors (multi-tenant via job data).

## Commandes

```bash
npm test -w @saas/api                     # unit (consumer-workers, worker.module, ...)
npm run typecheck -w @saas/api
npm run lint -w @saas/api
npm run build -w @saas/api                # produit dist/worker.js
npm run start:worker -w @saas/api
```
