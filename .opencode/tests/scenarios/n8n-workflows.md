# Scénario : Workflows n8n (CRUD, trigger, webhook, RBAC, SSRF)

## Contexte

- PostgreSQL (TypeORM, table `workflows`) et Redis (BullMQ, file `n8n`)
  disponibles.
- API démarrée, migrations appliquées.
- Un tenant + un utilisateur `owner` (JWT avec `tenantId`, header
  `x-tenant-id`) pour les routes de gestion.

## Étapes

1. Créer un workflow : `POST /api/v1/n8n/workflows` avec
   `{ name, n8nWorkflowId, webhookUrl, eventType }` (rôle `owner` ou `admin`).
2. Lister : `GET /api/v1/n8n/workflows` (même tenant uniquement).
3. Déclencher : `POST /api/v1/n8n/workflows/{id}/trigger` avec un payload —
   le use case appelle `webhookUrl` via `N8N_HTTP_CLIENT`.
4. Basculer l'état : `PATCH /api/v1/n8n/workflows/{id}/toggle`.
5. Tester le webhook entrant : `POST /api/v1/n8n/webhooks/n8n` avec le header
   `x-n8n-webhook-secret` configuré (rate limit 60/min).
6. Tester les refus : token `member` (403), JWT absent (401), `webhookUrl`
   localhost/réseau privé (400), workflow inactif (403), workflow inconnu (404).
7. Vérifier le fan-out domaine : chaque événement (`user.registered`,
   `project.created`) est publié sur `events` **et** `n8n` ; le
   `N8nWorkflowProcessor` déclenche les workflows actifs du tenant.

## Attendu

- Routes de gestion protégées par `JwtAuthGuard` + `TenantGuard` +
  `RolesGuard` (`owner`/`admin`) ; le `tenantId` du JWT est propagé dans les
  requêtes (isolation inter-tenants).
- `webhookUrl` validée côté DTO **et** re-vérifiée au déclenchement
  (garde SSRF : pas de `localhost`, IP privées/loopback/link-local, pas de
  `http` hors développement).
- Trigger d'un workflow inactif : `403 N8N_WORKFLOW.FORBIDDEN` ; workflow
  introuvable : `404 N8N_WORKFLOW.NOT_FOUND`.
- Webhook entrant : `200 { received: true }` avec secret valide ; rejet
  silencieux (401/403) si en-tête absent/invalide — jamais de fuite d'erreur.
- RabbitMQ/BullMQ : jobs `n8n` retentés (`attempts: 3`, `removeOnComplete: 100`) ;
  l'échec d'enfilement sur une file n'empêche pas l'autre (fan-out
  best-effort).

## Commandes

```bash
node apps/api/scripts/migrate.js run                          # appliquer les migrations
npm run test -w @saas/api                                     # tests unitaires (use cases, guard, validator SSRF)
cd apps/api && npx jest --config ./test/jest-e2e.json test/n8n.e2e-spec.ts
/workspace/.local/dbs/bin/redis-cli LLEN bull:n8n:waiting     # inspecter la file n8n
```