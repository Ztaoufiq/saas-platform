# Scénario : Pagination curseur — isolation multi-tenant

## Contexte

- PostgreSQL (TypeORM) et Redis disponibles, migrations appliquées.
- API démarrée avec préfixe `/api/v1`.
- Deux tenants A et B, chacun avec un utilisateur `owner` (JWT + header
  `x-tenant-id`), créés via le flux d'onboarding (`POST /api/v1/tenants`).
- Le curseur de pagination est opaque (base64url de `{ createdAt, id }`),
  sans `tenantId` : l'isolation repose uniquement sur le filtre
  `tenantId` du repository, alimenté par le JWT.

## Étapes

1. Créer 3 invoices pour le tenant B et 3 invoices pour le tenant A
   (`POST /api/v1/billing/invoices`).
2. Récupérer une page du tenant B avec `limit: 1` — noter `nextCursor`.
3. Rejouer ce curseur B sur la route du tenant A
   (`GET /api/v1/billing/invoices?cursor=<curseur B>&limit=10`, token A) :
   vérifier qu'aucun `item` n'est une invoice de B et que chaque `item`
   appartient bien à A.
4. Réciproquement : curseur A rejoué sur la route du tenant B → aucun
   `item` de A, chaque `item` appartient à B.
5. Lancer une requête avec un curseur malformé (base64url d'un JSON
   invalide) et un curseur dont le payload contient une date invalide
   (`createdAt: 'not-a-date'`) → les deux doivent renvoyer `400`, pas `500`.

## Attendu

- Les `items` d'une page sont toujours filtrés par le `tenantId` du JWT,
  même quand le curseur a été produit par un autre tenant.
- Un curseur JSON-validé mais malformé (parse impossible, champ absent,
  `id` vide, date invalide) → `400 BadRequestException` levée par le
  décodeur partagé (`.cursor.ts`) et propagée par les repositories
  (`user`, `project`, `invoice`, `workflow`).
- La pagination reste stable et ordonnée (`createdAt DESC, id DESC` pour
  les invoices ; `ASC` pour users/projects/workflows).

## Commandes

```bash
cd apps/api && npx jest --config ./test/jest-e2e.json test/invoices.e2e-spec.ts
npm test -w @saas/api                      # inclut cursor.spec.ts (codec partagé)
```