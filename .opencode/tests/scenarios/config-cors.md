# Scénario : Configuration CORS (CORS_ORIGINS / WEB_APP_URL)

## Contexte

- API démarrée en mode watch (`npm run dev -w @saas/api`), process détaché
  avec cwd `/workspace/apps/api`, logs dans `/tmp/api.log`, lancée avec
  `POSTGRES_HOST=postgres REDIS_HOST=redis MONGO_URI=mongodb://mongo:27017/saas`.
- `apps/api/.env` contient `CORS_ORIGINS=http://localhost:3000`.
- Bug historique : avec `@nestjs/config` + `ConfigModule.forRoot({ validate })`,
  les variables absentes de la classe `EnvironmentVariables` ne sont jamais
  copiées vers `process.env` (`assignVariablesToProcess` ne copie que les clés
  validées) → warning au démarrage et CORS ouvert à toutes les origines.
- Le bootstrap (`apps/api/src/main.ts`) n'émet pas de log `enableCors` ; il émet
  uniquement le warning `CORS_ORIGINS non défini` quand CORS est absent.
  La bonne vérification au démarrage est donc l'absence de ce warning.

## Prérequis

```bash
npm test -w @saas/api
npm run typecheck -w @saas/api
npm run lint -w @saas/api
```

## Étapes

1. Dans `/tmp/api.log`, vérifier l'absence du warning
   `CORS_ORIGINS non défini` au démarrage de l'API (whitelist active).
2. Vérifier le header CORS pour une origine autorisée :
   `curl -s -i -H "Origin: http://localhost:3000" http://localhost:3001/api/v1/health`
3. Vérifier qu'une origine non autorisée ne reçoit aucun header CORS :
   `curl -s -i -H "Origin: http://evil.example.com" http://localhost:3001/api/v1/health`
4. Vérifier que l'API répond toujours :
   `curl -s http://localhost:3001/api/v1/health`

## Attendu

- Étape 1 : aucun `WARN [Bootstrap] CORS_ORIGINS non défini` dans `/tmp/api.log`.
- Étape 2 : header `access-control-allow-origin: http://localhost:3000` et
  `access-control-allow-credentials: true`.
- Étape 3 : aucun header `access-control-allow-origin` dans la réponse
  (origine `http://evil.example.com` non autorisée par la whitelist).
- Étape 4 : HTTP 200 avec le payload health `{"status":"ok",...}`.
- Prérequis : tests unitaires, typecheck et lint sans erreur.

## Commandes

```bash
# Absence du warning au démarrage (retour 0 si le warning est absent)
! grep -q "CORS_ORIGINS non défini" /tmp/api.log

curl -s -i -H "Origin: http://localhost:3000" \
  http://localhost:3001/api/v1/health

curl -s -i -H "Origin: http://evil.example.com" \
  http://localhost:3001/api/v1/health

curl -s http://localhost:3001/api/v1/health
```
