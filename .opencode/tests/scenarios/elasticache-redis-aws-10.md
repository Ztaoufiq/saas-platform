# AWS-10 — ElastiCache Redis production (HA, TLS, AUTH)

- **Tâche** : AWS-10 (dépend de AWS-0/AWS-7)
- **Cibles** :
  - `infra/terraform/elasticache.tf`, `variables.tf`, `outputs.tf`, `README.md`
  - `apps/api/src/config/redis-options.ts` (+ `.spec.ts`)
  - `apps/api/src/config/configuration.ts`, `env.validation.ts` (+ `.spec.ts`)
  - `apps/api/src/infra/cache/redis-cache.module.ts`
  - `apps/api/src/infra/queue/bullmq-root-options.ts` (+ `.spec.ts`)
  - `apps/api/src/modules/health/health.module.ts`
  - `apps/search/src/config/redis-options.ts` (+ `.spec.ts`), `search-config.ts` (+ `.spec.ts`)
  - `apps/search/src/infra/queue/bull-root-options.ts` (+ `.spec.ts`)

## Comportement

### Terraform

- `aws_elasticache_replication_group` (cluster mode off) : 1 primary + replicas
  (`redis_num_cache_clusters` >= 2), `multi_az_enabled` + `automatic_failover_enabled`.
- `transit_encryption_enabled` + `at_rest_encryption_enabled` + `auth_token`
  généré par `random_password` (alphanumérique, sans `@"/`/espace).
- Secret Secrets Manager `<name>/redis` : host (primary endpoint), port, token,
  `scheme=rediss`, URI `rediss://:<token>@host:port` (token encodé), variables
  `REDIS_*` prêtes à injecter. Aucun secret en output (`redis_endpoint`, port,
  ARN/name uniquement). CA monté par la plateforme via `REDIS_TLS_CA_PATH`.

### Configuration applicative

- Helper framework-free : défauts dev `redis://localhost:6379`, sans TLS/AUTH ;
  `REDIS_URL` fournit host/port/db/credentials/TLS, les variables explicites
  prennent le pas. CA fichier (path gagne) ou inline, erreur claire avec `cause`.
- `bullmq` → `maxRetriesPerRequest: null` (workers bloquants) ; `client`
  (cache/refresh tokens/OAuth state/health) → valeur finie (défaut 3).
- API : KeyvRedis reçoit des options node-redis (`socket.tls`, AUTH séparée),
  ioredis (health) et BullMQ des options ioredis. URL sans credentials, jamais
  loggée.
- Search : `buildBullRootOptions` partage les mêmes options TLS/AUTH.

## Scénarios de test

1. **Défauts dev** : aucun TLS, aucun password, URL `redis://localhost:6379`.
2. **BullMQ vs client** : `maxRetriesPerRequest` `null` vs fini (même avec un
   override env).
3. **TLS** : `rediss://`, `rejectUnauthorized` par défaut `true`, CA via fichier
   ou inline, formes ioredis et node-redis correctes.
4. **AUTH** : username/password séparés, URL ne contient jamais le token.
5. **REDIS_URL** : credentials percent-encoded décodés, db/endpoint/TLS parsés,
   override par variables explicites, schéma invalide rejeté sans fuite.
6. **CA illisible/vide** : erreur explicite + `cause` (quand TLS actif seulement).
7. **Validation env** (API + search) : valeurs par défaut, parsing booléens,
   limites numériques invalides rejetées.
8. **Câblage** : options BullMQ transportent TLS/password/timeout.

## Vérification

```bash
npm test -w @saas/api -- --runInBand --runTestsByPath src/config/redis-options.spec.ts src/infra/queue/bullmq-root-options.spec.ts src/config/env.validation.spec.ts
npm test -w @saas/search -- --runInBand --runTestsByPath src/config/redis-options.spec.ts src/infra/queue/bull-root-options.spec.ts src/config/search-config.spec.ts
npm run typecheck -w @saas/api && npm run typecheck -w @saas/search
npm run lint -w @saas/api && npm run lint -w @saas/search
```

Terraform : validation statique uniquement (`terraform` absent localement) ;
aucune connexion Redis réelle disponible (pas de test de connexion/TLS live).
