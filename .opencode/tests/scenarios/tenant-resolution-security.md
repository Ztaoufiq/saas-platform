# Scénario : Résolution de tenant sûre (SEC-1 — anti-fusion / anti-squatting)

## Contexte

- API démarrée (`npm run dev -w @saas/api`), PostgreSQL + Redis disponibles.
- Migration `1700000000006-AddTenantEmailDomain` appliquée
  (`npm run migration:run -w @saas/api`).
- Le provider OAuth2 est mocké (route `/auth/oauth/callback`) : contrôle du
  profil retourné (`email`, `displayName`) sans provider externe.

## Étapes

1. OAuth callback avec `john@acme.com` → rejoint/crée le tenant du domaine
   `acme.com`, slug `john`.
2. OAuth callback avec `john@gmail.com` → **nouveau** tenant : slug `john-2`,
   domaine `gmail.com` (jamais d'adhésion au tenant `acme.com`).
3. OAuth callback avec `jane@acme.com` → même domaine + même local-part que
   l'étape 1 : rejoin du tenant `acme.com`.
4. OAuth callback avec `bob@acme.com` → même domaine, **slug différent** :
   rejoin du tenant `acme.com` (2ᵉ utilisateur du domaine, `member`). Aucune
   création de tenant → aucun 23505 (index unique `emailDomain`).
5. OAuth callback sans email (`email: ''`) → tenant dédié au slug de repli
   `user`, `emailDomain` **null** : jamais de fusion avec un autre profil
   anonyme ni avec un tenant nommé.
6. Vérification base : index unique partiel`IDX_tenants_emailDomain`
   (`emailDomain` non null), exactement **un** tenant par domaine.

## Attendu

- Étape 1 → 4 : redirection 302 puis échange `POST /auth/exchange` → 201.
- Étape 1 vs 2 : `user.tenantId` **différents**, `role` = `owner` dans les
  deux cas (aucun utilisateur absorbé en tant que `member` du tenant d'un
  autre domaine).
- Étape 1 vs 3 : `user.tenantId` identiques (rejoin légitime intra-domaine).
- Étape 1 vs 4 : `user.tenantId` identiques, `user.id` différents,
  `role` = `member` pour `bob` (un seul tenant `acme.com`).
- Étape 5 : retour 201, `tenantId` propre, `emailDomain` null en base (pas
  `''`), slug `user` (jamais `''`).
- Slug générés en base : `john` (`acme.com`), `john-2` (`gmail.com`),
  `user` (null).

## Commandes

```bash
# Exemple de vérification directe des invariants en base
psql "$DATABASE_URL" -c 'SELECT "slug", "emailDomain" FROM tenants ORDER BY "createdAt";'
psql "$DATABASE_URL" -c 'SELECT COUNT(*) FROM pg_indexes WHERE indexname = '\''IDX_tenants_emailDomain'\'';'
```

## Couverture automatisée

- Unitaire : `resolve-tenant.use-case.spec.ts` (slug libre, rejoin même
  domaine, **rejoin par domaine à slug différent**, **jamais de rejoin à
  domaine vide**, collision inter-domaines → `slug-2`, courses 23505 →
  relecture par domaine + rejoin ou `slug-2`, abandon borné) ;
  `auth.service.spec.ts` (email absent → `emailDomain: null` + slug `user`).
- E2E : `apps/api/test/auth-isolation.e2e-spec.ts` (non-fusion 2 domaines,
  rejoin même domaine, **même domaine + slug différent → rejoin sans 500** —
  nécessite PostgreSQL + Redis).