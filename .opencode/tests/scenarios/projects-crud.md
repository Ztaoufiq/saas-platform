# Scénario : CRUD des projets

## Contexte

- API démarrée (`npm run dev -w @saas/api`).
- PostgreSQL disponible (`docker compose up -d postgres`).
- La colonne `projects.tenantId` est un uuid PostgreSQL : le header
  `x-tenant-id` et le `tenantId` des JWT doivent être de vrais `id` de tenants
  (uuid), pas des slugs.
- Préparer deux tenants via `POST /api/v1/tenants` (route protégée par JWT
  uniquement, pas de TenantGuard) avec un JWT « onboarding » signé avec le
  `jwt.secret` (payload `{ sub, tenantId, email, role }`), puis récupérer les
  champs `id` retournés et les exporter en `$TENANT_A_ID` et `$TENANT_B_ID`.
- Signer ensuite `$TOKEN_A` avec `tenantId: $TENANT_A_ID` et `$TOKEN_B` avec
  `tenantId: $TENANT_B_ID`.

## Étapes

> Dans les commandes ci-dessous, `{id}` est un placeholder : le remplacer par
> l'`id` retourné à l'étape de création (`create.body.id`).

1. `POST /api/v1/projects` avec `{ "name": "Website redesign", "slug":
   "website-redesign", "description": "Refonte du site vitrine" }` (tenant A).
2. `GET /api/v1/projects/{id}` (tenant A) : récupération par id.
3. `GET /api/v1/projects` (tenant A) : liste (vide avant création, 1 élément après).
4. `POST /api/v1/projects` avec le même slug (tenant A) : conflit.
5. `POST /api/v1/projects` avec le même slug (tenant B) : autorisé.
6. `GET /api/v1/projects/{id du tenant B}` avec le token tenant A : introuvable.
7. `PATCH /api/v1/projects/{id}` avec `{ "name": "... v2", "slug": "...-v2" }`.
8. `PATCH /api/v1/projects/{id d'un 2e projet}` avec le slug du 1er projet :
   conflit (slug déjà pris par un autre projet du tenant).
9. `DELETE /api/v1/projects/{id}`.

## Attendu

- Étape 1 : `201` avec `id`, `name`, `slug`, `description`, `createdAt`,
  `updatedAt`.
- Étape 2 : `200` avec les mêmes données.
- Étape 3 : `200` avec `[]`, puis `[ { ... } ]`.
- Étape 4 : `409` avec `error: "Project.CONFLICT"`.
- Étape 5 : `201` (isolation positive).
- Étape 6 : `404` avec `error: "Project.NOT_FOUND"` (même code que non existant).
- Slug invalide (`INVALID_SLUG!`) : `400` (validation DTO).
- Sans `Authorization` : `401` ; avec `x-tenant-id` ≠ tenantId du JWT : `401`.
- Étape 7 : `200` avec les champs mis à jour ; PATCH sur id inexistant : `404`.
- Étape 8 : `409` avec `error: "Project.CONFLICT"`.
- Étape 9 : `204` ; DELETE sur id inexistant : `404`.
- `PATCH` avec `{ "description": null }` : `200` avec `"description": null`
  (effacement explicite).
- Un `x-tenant-id` non-uuid (JWT forgé) : `400` sur les routes de lecture
  (mapping 22P02), pas de 500.

## Commandes

```bash
# 0. Créer les tenants (JWT « onboarding ») et exporter les ids retournés.
curl -s -X POST http://localhost:3001/api/v1/tenants \
  -H "Authorization: Bearer $ONBOARDING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Project Tenant A","slug":"project-tenant-a"}'

curl -s -X POST http://localhost:3001/api/v1/tenants \
  -H "Authorization: Bearer $ONBOARDING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Project Tenant B","slug":"project-tenant-b"}'

# TENANT_A_ID=$(...id du premier tenant...) ; TENANT_B_ID=$(...id du second...)
# TOKEN_A=$(... JWT avec tenantId=$TENANT_A_ID ...) ; TOKEN_B=... 

curl -s -X POST http://localhost:3001/api/v1/projects \
  -H "Authorization: Bearer $TOKEN_A" -H "x-tenant-id: $TENANT_A_ID" \
  -H "Content-Type: application/json" \
  -d '{"name":"Website redesign","slug":"website-redesign","description":"Refonte du site vitrine"}'

curl -s http://localhost:3001/api/v1/projects/{id} \
  -H "Authorization: Bearer $TOKEN_A" -H "x-tenant-id: $TENANT_A_ID"

curl -s http://localhost:3001/api/v1/projects \
  -H "Authorization: Bearer $TOKEN_A" -H "x-tenant-id: $TENANT_A_ID"

curl -s -X PATCH http://localhost:3001/api/v1/projects/{id} \
  -H "Authorization: Bearer $TOKEN_A" -H "x-tenant-id: $TENANT_A_ID" \
  -H "Content-Type: application/json" \
  -d '{"name":"Website redesign v2","slug":"website-redesign-v2"}'

curl -s -X DELETE http://localhost:3001/api/v1/projects/{id} \
  -H "Authorization: Bearer $TOKEN_A" -H "x-tenant-id: $TENANT_A_ID"
```
