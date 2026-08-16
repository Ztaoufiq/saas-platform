# Scénario : Garde OAuth2 — 503 quand OAUTH_CLIENT_ID n'est pas configuré

## Contexte

- Bug : cliquer sur « Se connecter avec OAuth2 » redirigeait vers GitHub avec
  `client_id=` vide dans l'URL (`https://github.com/login/oauth/authorize?client_id=...`),
  produisant un 404 GitHub déroutant.
- Cause : `OAUTH_CLIENT_ID` / `OAUTH_CLIENT_SECRET` ne sont pas configurés dans
  `apps/api/.env` (normal en dev, credentials par déploiement).
- Fix : `OAuth2Client.getAuthorizationUrl()` lève désormais une
  `ServiceUnavailableException` (503) si `oauth.clientId` est vide/absent ou
  composé uniquement d'espaces (la valeur est trimée avant la garde), au lieu
  de construire une URL cassée (`client_id=%20%20%20`).

## Prérequis

- API démarrée en mode watch : `npm run dev -w @saas/api` (process détaché,
  logs dans `/tmp/api.log`), attendre que le port 3001 écoute
  (`curl -s -o /dev/null http://localhost:3001/api/v1/health` doit répondre).
- Vérifier que `OAUTH_CLIENT_ID` est bien vide dans `apps/api/.env` :
  `grep '^OAUTH_CLIENT_ID=' apps/api/.env` doit afficher une valeur vide
  (`OAUTH_CLIENT_ID=`).

```bash
npm test -w @saas/api
npm run typecheck -w @saas/api
npm run lint -w @saas/api
```

- Les tests e2e nécessitent les bases accessibles (Docker Compose, hostnames
  `postgres`/`mongo`/`redis`) :

```bash
POSTGRES_HOST=postgres REDIS_HOST=redis MONGO_URI=mongodb://mongo:27017/saas npm run test:e2e -w @saas/api
```

## Étapes

1. Vérifier que l'API répond en 503 avec le message explicite :
   `curl -s -i http://localhost:3001/api/v1/auth/login`
2. Vérifier le body JSON (message en français, aucun secret exposé).
3. Vérifier que l'API reste opérationnelle :
   `curl -s http://localhost:3001/api/v1/health`

## Attendu

- Étape 1 : HTTP `503 Service Unavailable` (plus de redirection 302 vers GitHub).
- Étape 2 : body JSON
  `{"message":"OAuth2 non configuré : la variable d'environnement OAUTH_CLIENT_ID est absente ou vide","error":"Service Unavailable","statusCode":503}`.
  Le message ne contient ni `OAUTH_CLIENT_SECRET`, ni aucun credential.
- Étape 3 : HTTP 200 avec le payload health `{"status":"ok",...}`.
- Tests : unitaires, e2e, typecheck et lint sans erreur.

## Commandes

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/api/v1/auth/login
# attendu : 503

curl -s http://localhost:3001/api/v1/auth/login
# attendu : {"message":"OAuth2 non configuré : la variable d'environnement OAUTH_CLIENT_ID est absente ou vide","error":"Service Unavailable","statusCode":503}

curl -s http://localhost:3001/api/v1/health
# attendu : {"status":"ok",...}
```
