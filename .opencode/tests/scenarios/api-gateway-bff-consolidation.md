# Scénario : API Gateway — consolidation du BFF Next.js comme edge naturel

## Contexte

- La feuille de route microservices Phase 1 prévoyait une « API Gateway :
  routage central vers les services », avec le BFF Next.js (route handlers
  `apps/web`) servant d'edge naturel en attendant.
- Aucun driver d'extraction de services n'existe (monolithe modulaire
  conservé). L'« API Gateway » est donc **matérialisée par le BFF consolidé** :
  config d'URL et gestion d'erreurs centralisées, plus aucune duplication.
- Frontend : Next.js 15 App Router (BFF = route handlers), tests Vitest.

## Objectif

Faire du BFF un edge naturel DRY et cohérent : une seule source de vérité pour
l'URL de l'API (`@saas/shared` : `API_PREFIX`/`API_VERSION`) et un seul mapping
d'erreur `ApiError → HTTP`. Zéro duplication résiduelle en `src/` hors tests.

## Étapes

### 1. Helpers BFF (`apps/web/src/lib`)

1. `api-config.ts` : `apiBaseUrl()` (override `NEXT_PUBLIC_API_URL`, chaîne
   vide → fallback construit depuis `API_PREFIX`/`API_VERSION` de
   `@saas/shared`) et `apiUrl(path)` (concaténation **normalisée** : pas de
   double trailing slash, ajout du leading slash manquant).
2. `route-handler.ts` : `handleApiError(error)` — `ApiError` 401 →
   « non authentifié », autre statut → message d'erreur, erreur inconnue →
   500 « Erreur interne du serveur ».

### 2. Migration des callers

1. Route handlers « ressource » (members/[id], members/[id]/invite, projects,
   projects/[id]) : remplacer les blocs catch dupliqués par
   `handleApiError(error)`.
2. Route handlers auth (exchange, refresh) : utiliser `apiUrl(path)` (gestion
   d'erreur dédiée conservée : cookies de session).
3. `lib/api.ts` : `apiFetch` utilise `apiUrl(path)` (headers `x-tenant-id` +
   Bearer inchangés).
4. Page `/login` : `href` OAuth via `apiUrl('/auth/login')`.

### 3. Tests

1. `__tests__/api-config.spec.ts` : fallback par défaut, override env, chaîne
   vide → fallback, pas de double slash, leading slash ajouté.
2. `__tests__/route-handler.spec.ts` : 401, autre statut, erreur inconnue.
3. `app/login/__tests__/page.spec.tsx` : href par défaut + override env.
4. Les specs existants des route handlers (messages français « non
   authentifié » / « Erreur interne du serveur ») doivent rester VERTs.
5. `vitest.config.ts` : `esbuild: { jsx: 'automatic' }` (premier spec `.tsx`).

## Attendu

- 13 suites / 75 tests web VERTs, typecheck 0 erreur, lint 0 erreur.
- Grep de contrôle : plus aucune occurrence de `NEXT_PUBLIC_API_URL` ni de
  `localhost:3001/api/v1` en dur hors `api-config.ts` et `__tests__`.
- Multi-tenant intact : `apiFetch` propage toujours `x-tenant-id` et Bearer
  depuis les cookies.
- Aucun secret exposé (`NEXT_PUBLIC_API_URL` public par design).

## Commandes

```bash
cd apps/web
npm test                 # 13 suites / 75 tests
npm run typecheck        # 0 erreur
npm run lint             # 0 erreur
```