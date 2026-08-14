# Scénario : Isolation multi-tenant

## Contexte

- Deux tenants : `tenant-a` et `tenant-b`, chacun avec un utilisateur.
- JWT valides pour chaque utilisateur (mêmes durées, secrets de test).

## Étapes

1. Appeler `GET /api/v1/users/me` avec le JWT de `tenant-a` et
   `x-tenant-id: tenant-a` → OK (200).
2. Appeler `GET /api/v1/users/me` avec le JWT de `tenant-a` et
   `x-tenant-id: tenant-b` → `401` (TenantGuard).
3. Appeler sans header `x-tenant-id` → `401`.
4. (Si module de données) : le user de `tenant-a` ne voit jamais les données
   de `tenant-b`.

## Attendu

- Aucun croisement de données entre tenants.
- Le header `x-tenant-id` est obligatoire sur les routes protégées.
- Le JWT d'un tenant est rejeté pour un autre tenant.

## Commandes

```bash
curl -s http://localhost:3001/api/v1/users/me \
  -H "Authorization: Bearer $TOKEN_A" -H "x-tenant-id: tenant-b"
# attendu : 401
```
