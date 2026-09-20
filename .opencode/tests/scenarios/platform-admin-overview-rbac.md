# SEC-4 — `/analytics/overview` réservé aux administrateurs plateforme

- **ID** : SEC-4 🟡 MOYENNE
- **Cible** : `apps/api/src/modules/analytics/analytics.controller.ts` (route
  `GET /analytics/overview`), `apps/api/src/common/guards/platform-admin.guard.ts`
- **Décision produit (2026-09-20)** : ✅ l'option préconisée est **validée** —
  rôle plateforme **distinct** de l'utilisateur (un `PlatformAdminGuard` +
  allowlist `PLATFORM_ADMIN_EMAILS`), `/overview` passe sous ce guard,
  tenant owner/admin → 403.

## Faille

`analytics.controller.ts:45-53` gatait `/overview` par `RolesGuard`
(`owner`/`admin`) — rôles **scopés tenant** → n'importe quel owner/admin d'un
tenant lisait les agrégats de TOUS les tenants (revenus, volumes, users,
projets) : fuite de données plateforme par un rôle qui n'a aucune raison
légitime de la voir.

## Correctif (tel que validé)

- **Guard dédié** `PlatformAdminGuard` (`common/guards/`) : autorise
  uniquement les emails présents dans l'allowlist `platformAdmin.emails`
  (env `PLATFORM_ADMIN_EMAILS`, CSV → `parseEnvList`). La décision repose sur
  **l'email du JWT**, pas sur le rôle tenant — un owner avec un email
  allowlisté accède, un owner sans email allowlisté n'accède pas.
- **Fail-closed permanent** : `request.user` absent, allowlist vide (env non
  configuré), email absent ou non allowlisté → `ForbiddenError('Analytics', ...)`
  → HTTP 403 `Analytics.FORBIDDEN` (pattern identique à `RolesGuard`).
- **Normalisation** `trim().toLowerCase()` des deux côtés (JWT + allowlist) —
  pas de fuite par casse.
- **Câblage** : `env.validation.ts` (`PLATFORM_ADMIN_EMAILS?`), `configuration.ts`
  (`platformAdminConfig`), `app.module.ts` (`load:`), `.env.example` documenté.
- **Routes tenant-scopées intouchées** : `/tenant`, `/activity`, `/trends`
  restent sur `JwtAuthGuard, TenantGuard` (classe) ; `RolesGuard`/`@Roles`
  restent en place pour n8n (n8n.controller.ts) — non supprimés.

## Tests

- **Unitaire** (`common/guards/platform-admin.guard.spec.ts`, 9 cas) :
  email allowlisté → `true` ; tenant owner/admin (email non allowlisté) →
  `ForbiddenError` ; normalisation casse ; **owner avec email allowlisté →
  `true`** (la décision repose sur l'email, pas le rôle) ; allowlist vide →
  fail-closed ; `request.user` absent → fail-closed ; user sans email →
  fail-closed ; code `Analytics.FORBIDDEN` vérifié.
- **E2E** (`test/analytics.e2e-spec.ts`) : 403 tenant owner / 403 tenant admin /
  403 member ; 200 admin plateforme allowlisté (`admin-platform@acme.test`,
  JWT signé avec le même `JwtService`). `PLATFORM_ADMIN_EMAILS` posée dans
  `test/jest-e2e.setup.ts` (setupFiles, **avant** la compilation du
  `AppModule`). Non exécutés (DB absente) mais compilés par typecheck.
- **Verdict** : reviewer **APPROUVÉ** (0 critique, 0 majeur, 3 mineurs — m2
  « owner allowlisté → true » traité par +1 test) → tester **VERT
  (67 suites / 337 tests, typecheck/lint/build OK)**.

## Vérification manuelle (avec DB)

```bash
# Owner/Admin/Member d'un tenant → 403 Analytics.FORBIDDEN
curl -s http://localhost:3001/api/v1/analytics/overview \
  -H "Authorization: Bearer <token>" \
  -H "x-tenant-id: <uuid-v4>" | jq

# Admin plateforme (email dans PLATFORM_ADMIN_EMAILS) → 200
PLATFORM_ADMIN_EMAILS="ops@acme.com,admin@acme.com" npm run start:dev
```