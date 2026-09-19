# SEC-5 — Validation du format uuid v4 du header `x-tenant-id`

- **ID** : SEC-5 🟡 MOYENNE
- **Cible** : `apps/api/src/common/tenancy/tenant.guard.ts` (gardes du header)
- **Faille** : le guard acceptait **n'importe quelle chaîne non vide** dans
  `x-tenant-id` (pas de contrôle de forme, alors que Swagger déclare pourtant
  « uuid » — `common/swagger.ts:20` `format: 'uuid'` — et que les IDs réels
  sont des `randomUUID()` v4, `tenant.repository.ts:46`). Un header bogué
  (`'tenant-a'`, chemin relatif `'../etc'`, uuid tronqué) atteignait
  `assertTenantAccess` / le mismatch → comportement incohérent avec la doc
  Swagger et le rangement de la plateforme.

## Ordre de garde (après correctif — garde format insérée)

1. header **tableau** → 401 (`En-tête tenant invalide`)
2. header **absent** → 401 (`En-tête manquant : x-tenant-id`)
3. header **non-uuid v4** → **400 `BadRequestException`** (`Format invalide :
   x-tenant-id (uuid attendu)`) ← NOUVEAU SEC-5
4. `request.user` **absent** → 401 `Authentification requise` (fail-closed
   SEC-3 — inchangé)
5. `assertTenantAccess(request.user.tenantId, tenantId)` — mismatch → 401
   (SEC-1 ; log warn + `correlationId`)

La garde format est placée **après** les 401 header (aucun changement) et
**avant** le fail-closed SEC-3 → une requête au format invalide est rejetée
dès l'en-tête, sans jamais atteindre l'isolation ni la logique auth.

## Correctif

- **`apps/api/src/common/tenancy/tenant.guard.ts:13-14`** : constante
  `UUID_V4_PATTERN` — regex **uuid v4 stricte** : `/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i`
  (1ʳᵉ version fixe `4`, 3ᵉ `. `[89ab]` variante RFC 4122, flag `i`).
- **Garde 3ᵉ position** (`tenant.guard.ts:40-42`) : si
  `!UUID_V4_PATTERN.test(tenantId)` → `throw new BadRequestException(
  'Format invalide : x-tenant-id (uuid attendu)')` — **sans refléter la
  valeur** (anti-oracle / anti-XSS réflexion). `BadRequestException` importée
  depuis `@nestjs/common` (le guard est un adaptateur HTTP NestJS — OK).
- Ordre des erreurs **harmonisé de bout en bout** : les test/e2e
  (SEC-1/2/3 + SEC-5) utilisent maintenant de **vrais uuids v4** en header,
  JWT et assertions — convergence avec le `format: 'uuid'` Swagger déjà
  déclaré et avec les `randomUUID()` réels de la persistance.

## Tests

- **Unitaire** (`tenant.guard.spec.ts:53-62`) : « rejette un header qui n'est
  pas un uuid v4 → BadRequestException » — header présent + `request.user`
  présent (isole la garde de format, aucun mock ne masque) ; les 6 ids
  `tenant-1/tenant-2` du fichier sont passés à de vrais uuids v4 (constantes
  `TENANT_UUID_A`/`TENANT_UUID_B` harmonisées).
- **E2E** (`tenants.e2e-spec.ts:134-143`, `auth-isolation.e2e-spec.ts`) :
  « header non-uuid → 400 (tenant-format) » + tous les slugs des requêtes
  `tenant-a/tenant-b` remplacés par des uuids v4 — **détecterait la
  régression « pas de garde de format »** sur l'ancien code (`tenant-a`
  passait, maintenant 400).
- **Verdict** : reviewer APPROUVÉ (0 majeur — 3 mineurs : littéraux e2e
  restants hors doubler, message, regex compartible) → tester **VERT
  (65 suites / 322 tests, typecheck/lint OK)**.
