# SEC-3 — TenantGuard fail-closed (anti fail-open)

- **ID** : SEC-3 🟠 MAJEUR
- **Cible** : `apps/api/src/common/tenancy/tenant.guard.ts`
- **Faille** : guard **fail-open** — `canActivate` retournait `true` sans
  condition si `request.user` absent (`tenant.guard.ts:25-45`), faute d'un
  `return true` final inconditionnel.
- **Correctif** : **fail-closed** — garde `if (!request.user) throw new
  UnauthorizedException('Authentification requise')` **en premier** (avant
  tout `return true`), puis `assertTenantAccess(request.user.tenantId,
  tenantId)` exécutée sans condition. Aucun chemin de retour `true` sans
  `request.user`.

## Modèle d'attaque

| Élément | Valeur |
|---|---|
| Acteur | Client HTTP quelconque |
| Prérequis | Connaître un `tenantId` valide (slug public) |
| Requête | `GET /api/v1/tenants/<id>` avec `x-tenant-id: <tenantId>` **sans JWT** |
| Impact attendu (ancien code) | `TenantGuard` retournait `true` (fail-open) → la route passait si le controller oubliait `JwtAuthGuard` |
| Impact après correctif | **401 `UnauthorizedException`** (fail-closed) — l'accès est refusé tant que l'utilisateur n'est pas authentifié |

## Ordre de validation (après correctif)

1. `x-tenant-id` **tableau** → 401 `En-tête tenant invalide`
2. `x-tenant-id` **absent** → 401 `En-tête manquant`
3. `request.user` **absent** → 401 `Authentification requise` (**fail-closed**)
4. `assertTenantAccess(request.user.tenantId, tenantId)` sans condition
   - `TenantMismatchError` → log warn structuré + 401
   - toute autre erreur → rethrow

## Tests

- **Unitaire** (`tenant.guard.spec.ts`) : « lève `UnauthorizedException` si
  `request.user` est absent (fail-closed) » — **détecterait la régression
  fail-open sur l'ancien code** (le header est présent mais `user` absent :
  l'ancien `return true` ne lèverait rien).
- **E2E** (`tenants.e2e-spec.ts`) : « sans JWT mais avec x-tenant-id valide →
  401 (fail-closed) » — non exécuté (DB absente).
- **Verdict** : reviewer APPROUVÉ (0 critique / 0 majeur / 3 mineurs) → tester
  **VERT (65 suites / 321 tests, typecheck/lint OK)**.
