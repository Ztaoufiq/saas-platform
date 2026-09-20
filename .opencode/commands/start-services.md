---
description: Démarre l'environnement de développement local (Docker : postgres/mongo/redis, build des packages partagés, migrations DB, API sur 3001, Web sur 3000). Idempotente — à lancer à chaque nouvelle session.
agent: orchestrator
---

# Commande `/start-services` — Démarrage de l'environnement de développement

Démarre toute la stack de développement local de façon **idempotente**
(ne relance que ce qui manque). Séquences à exécuter dans l'ordre, en
français, sans poser de question.

## Étapes

### 1. Infra Docker (postgres, mongo, redis)
- Vérifier si `docker` est disponible (`command -v docker`).
- **Si absent** : signaler un warning « Docker indisponible — infra non
  démarrée » et **continuer** vers les étapes 2-4 (elles peuvent échouer
  sans DB, c'est acceptable).
- **Si présent** : vérifier les ports 5432 (postgres), 27017 (mongo),
  6379 (redis). Pour chaque port fermé, lancer
  `docker compose up -d --wait postgres mongo redis` (au besoin en une
  seule commande), puis attendre la readiness des services concernés
  (poll `curl -s` ou `nc -z` sur le port, timeout ~30 s).

### 2. Build des packages partagés
- `npm run build -w @saas/shared`
- `npm run build -w @saas/shared-auth`
- (échec → warning, ne pas bloquer)

### 3. Migrations DB
Dans `apps/api` :
- `npx tsc -p tsconfig.cli.json`
- `node scripts/migrate.js run`
- (échec → warning si la DB n'est pas joignable)

### 4. Serveurs dev
- **API** : port 3001 fermé → lancer en arrière-plan détaché
  `npm run start:dev` dans `apps/api` (stdout/err vers un fichier de log
  dans `/tmp`, PID consigné).
- **Web** : port 3000 fermé → lancer en arrière-plan détaché
  `npm run dev` dans `apps/web`.
- Si une port est déjà ouvert, ne rien relancer (message « déjà actif »).

### 5. Readiness + rapport
- Poller les ports 3001 (API) et 3000 (Web) (timeout ~45 s chacun).
- Produire un tableau final : service / port / état
  (déjà actif | démarré | introuvable | absent).

## Exigences
- Ne **jamais** committer en lançant cette commande.
- Réponse **exclusivement** en français.
- Si un service ne démarre pas, donner 2-3 causes probables et la commande
  de diagnostic associée (sans corriger le code).