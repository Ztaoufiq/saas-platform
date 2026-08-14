# Scénario : Création d'un tenant

## Contexte

- API démarrée (`npm run dev -w @saas/api`).
- PostgreSQL disponible (`docker compose up -d postgres`).
- Les routes `/tenants` sont protégées par JWT : générer un JWT de test signé
  avec le `jwt.secret` de la config (ex. `new JwtService({ secret })`, payload
  `{ sub, tenantId, email, role }`) et l'exporter en `$TOKEN`.

## Étapes

1. `POST /api/v1/tenants` avec `{ "name": "Acme Corp", "slug": "acme" }` et le
   header `Authorization: Bearer $TOKEN`.
2. `GET /api/v1/tenants/{id}` avec `Authorization` et `x-tenant-id: {id}` :
   le JWT doit porter `tenantId` = id du tenant créé (le contrôleur exige
   `user.tenantId === id`).
3. `POST /api/v1/tenants` avec le même slug et `Authorization`.
4. Isolation : `GET /api/v1/tenants/{id}` avec `x-tenant-id` différent du
   `tenantId` du JWT → `401` (TenantGuard).

## Attendu

- Étape 1 : `201` avec `id`, `name`, `slug`, `createdAt`.
- Étape 2 : `200` avec les mêmes données.
- Étape 3 : `409` avec `error: "Tenant.CONFLICT"`.
- Un slug invalide (`INVALID_SLUG!`) : `400` (validation DTO).
- Sans `Authorization` : `401` sur toutes les routes.

## Commandes

```bash
curl -s -X POST http://localhost:3001/api/v1/tenants \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Acme Corp","slug":"acme"}'

curl -s http://localhost:3001/api/v1/tenants/{id} \
  -H "Authorization: Bearer $TOKEN" -H "x-tenant-id: {id}"
```
