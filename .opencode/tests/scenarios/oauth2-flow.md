# Scénario : Flux OAuth2

## Contexte

- API démarrée avec `OAUTH_CLIENT_ID`/`OAUTH_CLIENT_SECRET` configurés
  (fournisseur de test ou GitHub OAuth App).
- Web démarré (`npm run dev -w @saas/web`) sur le port 3000.

## Étapes

1. `GET http://localhost:3000/login` → cliquer « Se connecter avec OAuth2 ».
2. Le navigateur est redirigé vers le fournisseur OAuth2
   (`GET /api/v1/auth/login` puis redirection).
3. Consentement fournisseur → redirection vers
   `/api/v1/auth/oauth/callback?code=...`.
4. L'API échange le code, crée/retrouve le tenant + utilisateur, émet un JWT.
5. Redirection vers `http://localhost:3000/callback?token=...&tenantId=...`.
6. Le cookie `access_token` est posé, redirection vers `/dashboard`.
7. `/dashboard` affiche l'email, le tenant et le rôle de l'utilisateur.

## Attendu

- Aucun token visible dans l'historique après redirection.
- Cookie `access_token` + `tenant_id` posés.
- `GET /api/v1/users/me` répond `200` avec l'utilisateur.

## Cas d'échec

- Code invalide → `401` (échange OAuth2 échoué).
- Sans token, `/dashboard` redirige vers `/login`.
