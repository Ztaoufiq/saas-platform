# Scénario : Vérification du paramètre OAuth `state` (SEC-2 — anti login-CSRF)

## Contexte

- API démarrée (`npm run dev -w @saas/api`), PostgreSQL + Redis disponibles.
- Le provider OAuth2 est mocké (suite `auth-isolation.e2e-spec.ts`) : contrôle
  du profil retourné sans provider externe. `OAUTH_CLIENT_ID` non requis en
  e2e (mock).
- `GET /auth/login` persiste le `state` en Redis (TTL 10 min) et le lie au
  navigateur via le cookie httpOnly `oauth_state`.

## Étapes

1. `GET /auth/login` → 302 vers le provider ; le header `Set-Cookie` contient
   `oauth_state=<state>` (httpOnly, SameSite=Lax) ; l'entrée
   `oauth:state:<state>` existe en Redis.
2. Callback nominal : `GET /auth/oauth/callback?code=...&state=<state>` avec le
   cookie `oauth_state=<state>` → 302 vers la webapp avec un code d'échange ;
   l'entrée Redis a été **consommée** (supprimée).
3. Rejeu : même call que l'étape 2 (même `state` + même cookie) → **400**.
4. Callback sans paramètre `state` → **400** (aucune consommation).
5. Callback avec un `state` inconnu (UUID random) mais cookie cohérent →
   **400** (consommation échouée).
6. Callback avec un `state` sans cookie `oauth_state` (ou cookie différent) →
   **400** (aucune consommation).

## Attendu

- Toute exécution du callback rejette le login avant **tout échange de code**
  si le `state` est absent, inconnu, expiré, rejoué ou non lié au cookie.
- Étape 1 → 2 : aucun échec ; `POST /auth/exchange` reste fonctionnel (201)
  après un login nominal.
- `state` rejoué → 400 ; `state` non lié au cookie → 400 ; aucun état Redis
  orphelin consommable après échec de validation cookie.

## Commandes

```bash
# Vérification directe : un login pose bien le cookie et la clé Redis
curl -i "http://localhost:3001/api/v1/auth/login"
redis-cli --scan --pattern 'oauth:state:*'
```

## Couverture automatisée

- Unitaire : `redis-oauth-state-store.service.spec.ts` (save avec TTL, consume
  one-time, inconnu → false, expiré → false, replay → false) ;
  `auth.controller.spec.ts` (login persiste + cookie httpOnly + redirect ;
  callback nominal ; state manquant ; cookie manquant ; cookie ≠ state ;
  replay → consume false).
- E2E : `apps/api/test/auth-isolation.e2e-spec.ts` (login nominal avec cookie,
  callback nominal 302, **state absent → 400**, **state inconnu → 400**,
  **replay → 400**, cookie incohérent → 400 — nécessite PostgreSQL + Redis).