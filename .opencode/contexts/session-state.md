# Contexte de session — Environnement local

> Fichier de reprise : relire ce document AVANT toute action après un
> redémarrage de la machine/conteneur. Date de dernière mise à jour :
> 2026-08-16.

## État global

- Le projet est **finalisé et commité** :
  - `503a65f` : commit initial (Clean Architecture, OAuth2, CI/CD, Terraform,
    Helm).
  - `020aa56` : correctifs de démarrage local (`@saas/shared` buildable,
    `_id` Mongoose, `.gitignore`).
  - `e246e2a` : module API **Projects** tenant-scoped (core/infra/modules +
    e2e).
  - `d8e63b0` : **UI web Projects** (page, route handlers, client, Swagger
    `x-tenant-id`).
- L'utilisateur travaille en **local uniquement** (pas de CI/CD/deploy à
  traiter). La fonctionnalité locale choisie (Projects) est **livrée et
  validée** ; un prochain domaine peut être ajouté en suivant les mêmes
  patterns (facturation, analytics, etc.).

## Environnement local : bases de données SANS Docker

- **Impossible d'utiliser Docker** dans cet environnement (pas de root/sudo,
  pas de docker). Les bases ont été installées en userland (Debian 12).
- **Emplacement persistant** : `/workspace/.local/dbs/` (~610 Mo)
  - `bin/` : `postgres`, `pg_ctl`, `initdb`, `psql` (PostgreSQL 15.18 Debian),
    `redis-server` (7.2.5 compilé), `mongod` (7.0.14)
  - `data/` : `pgdata/` (initdb : user `saas`, auth trust, locale C.UTF-8),
    `mongo/` (dbpath), `appendonlydir/` (Redis AOF)
  - `opt/pg/` : paquets Debian extraits (postgresql-15, postgresql-client-15)
  - `logs/` : `postgres.log`, `mongo.log`, `redis.log`, `api.log`
  - `dbctl.sh` : script de gestion
- **Script de gestion** : `/workspace/.local/dbctl.sh` (alias symlink vers
  `dbs/dbctl.sh`) — commandes : `init|start|stop|status`. Le script résout
  son chemin réel avec `readlink -f` (indispensable via le symlink).
- **Installation d'origine** (non reproductible si purgée) : les binaires
  venaient de `/tmp/opencode/dbs/` (npm `embedded-postgres` échoué — ICU60
  incompatible ; solution retenue : `.deb` Debian bookworm extraits + Redis
  compilé + tarball MongoDB officiel). Le dossier `/tmp` peut être purgé au
  reboot — tout ce qui est nécessaire vit dans `/workspace/.local/dbs/`.

## Procédure de redémarrage complet (après reboot)

```bash
# 1. Bases locales (sans Docker)
/workspace/.local/dbctl.sh start          # postgres 5432, mongo 27017, redis 6379

# 2. API (préfixe /api/v1, Swagger /api/docs)
cd /workspace/apps/api
setsid node dist/main > /workspace/.local/dbs/logs/api.log 2>&1 < /dev/null &

# 3. Vérifications
curl http://localhost:3001/api/v1/health   # → {"status":"ok",...}
curl -o /dev/null -w "%{http_code}" http://localhost:3001/api/docs  # → 200

# 4. (si `dist` obsolète) rebuild : npm run build -w @saas/shared && npm run build -w @saas/api
```

- **Redémarrage de l'API** : `kill <pid>` puis relancer (trouver le pid :
  `pgrep -f "[n]ode dist/main"`).
- **Attention** : NE JAMAIS utiliser `pkill -f "node dist/main"` ou
  `pkill -f "npm run start"` — le shell d'exécution se tue lui-même (le
  pattern matche la ligne de commande du shell). Toujours utiliser le
  crochet `"[n]ode dist/main"`.

## Pièges connus de l'environnement

1. **Locale** : le conteneur déclare `LANG=en_US.UTF-8` mais seule
   `C.UTF-8` existe → toujours lancer les bases avec
   `LC_ALL=C.UTF-8 LANG=C.UTF-8` (le script dbctl.sh le fait).
   `initdb` sans `--locale=C.UTF-8 --encoding=UTF8` échoue.
2. **`pkill` auto-match** : voir ci-dessus — utiliser les crochets.
3. **API en arrière-plan** : `setsid` obligatoire (le timeout du shell tue
   le process group, même avec `nohup`).
4. **Le worker BullMQ de l'API en cours interfère avec les e2e** : si
   l'API tourne pendant `npm run test:e2e`, elle consomme les jobs audit
   des tests (échecs étranges). Arrêter l'API avant les e2e.
5. **`@saas/shared` doit être buildé** avant API/Web : le package expose
   `dist/` désormais (correction appliquée). Ordre : `npm run build -w
   @saas/shared` puis les builds api/web.

## Correctifs de démarrage local — DÉJÀ COMMITÉS (`020aa56` + `e246e2a` + `d8e63b0`)

```
 M .gitignore                                  (ajout `.local/`)        → 020aa56
 M apps/api/src/infra/persistence/mongoose/schemas/audit-log.schema.ts → 020aa56
 M apps/api/src/main.ts                                                → e246e2a
 M apps/api/test/app.e2e-spec.ts               → e246e2a + d8e63b0
 M packages/shared/package.json                                        → 020aa56
 M packages/shared/src/index.ts                                        → 020aa56
 M packages/shared/tsconfig.json                                       → 020aa56
 ?? apps/api/src/common/swagger.ts             → e246e2a
 ?? .opencode/contexts/session-state.md        (ce fichier)            → d8e63b0
```

Contenu (historique, ne rien re-committer) :
- **`@saas/shared` buildable** : `tsconfig` passe de `emitDeclarationOnly`
  à NodeNext + émission JS, `package.json` pointe `main`/`types`/`exports`
  vers `dist/`, `src/index.ts` avec extensions `.js` explicites. Corrige
  `ERR_UNSUPPORTED_DIR_IMPORT` (l'API ne démarrait pas).
- **Schéma Mongoose audit** : retrait de `@Prop({ auto: true }) _id` qui
  cassait la génération d'`_id` → `MongooseError: document must have an _id
  before saving` sur chaque écriture d'audit.
- **Swagger DRY** : nouvelle `apps/api/src/common/swagger.ts` (`setupSwagger`),
  utilisée par `main.ts` et le test e2e.
- **`app.e2e-spec.ts`** : adapté aux guards (JWT de test), setup Swagger,
  + test 401 sur route protégée.

Message de commit suggéré :
`fix: démarrage local (build @saas/shared, _id Mongoose, e2e adaptés aux guards)`

## État des validations (à re-exécuter si besoin)

| Commande | Résultat |
|---|---|
| `npm run lint` | vert (0 erreur) |
| `npm run typecheck` | vert |
| `npm run test` (unit) | **15 suites / 40 tests** |
| `npm run test:e2e` | **5 suites / 28 tests** (nécessite bases UP, API arrêtée) |
| `npm run build` | vert (API + Web) |

Dernière exécution complète : session du 2026-08-16 (feature Projects).

## Config opencode

- ✅ **MISE À JOUR (2026-08-31)** : les subagents `codegen`, `reviewer`,
  `tester` sont opérationnels avec `model: opencode/big-pickle` (vérifié dans
  `.opencode/agents/*.md`). La note « utiliser `subagent_type: general` » ci-
  dessous est **obsolète** depuis le restart post-correction. Déléguer
  normalement via `subagent_type: "codegen" | "reviewer" | "tester"`.

- (Historique) Les agents personnalisés (`codegen`, `reviewer`, `tester`)
  avaient un modèle invalide en cache (`anthropic/claude-sonnet-4-6`) →
  utiliser `subagent_type: "general"` pour toute délégation. Les fichiers ont
  été corrigés sur disque (`opencode.json` + `.opencode/agents/*.md` →
  `opencode/big-pickle`) mais ne prennent effet qu'après **restart
  d'opencode** (voir `.opencode/config.md`).

## Prochaines étapes

1. **Le `.env` local** (`apps/api/.env`) contient un `JWT_SECRET` généré —
   jamais committer (déjà ignoré par git).
2. **Prochaine fonctionnalité** : au choix de l'utilisateur, en suivant le
   pipeline complet (codegen → unit → reviewer → e2e → scénario → commit).
   Idées candidates : UI web tenants/users, domaine Billing, Analytics,
   améliorations dashboard.
3. Ce fichier peut être re-commité si modifié (validation utilisateur
   requise — la version actuelle est dans `d8e63b0`).

## Session du 2026-08-16 — récapitulatif (feature Projects web)

### Ce qui a été fait

- **Reviewer** : verdict ACCEPTÉ sur le frontend Projects (2 passes).
- **Codegen** : 4 corrections mineures appliquées puis re-reviewées
  (gestion 204 dans `apiFetch`, `deleteProject` simplifié, redirection
  `/login` sur 401 dans le client, validation défensive du route handler).
- **Scénario web `/projects` validé de bout en bout** (mode production
  `next start`, JWT de test signés, tenants `tenant-alpha-web` /
  `tenant-beta-web` insérés en base) : 8 étapes OK + isolation A/B.
- **Validations finales** : lint vert, typecheck vert, unit 15 suites/40
  tests, e2e 5 suites/28 tests, build vert.

### Pièges rencontrés (à connaître)

1. **L'API préexistante de la session précédente tournait sur un vieux
   dist** (démarrée à 15:15, dist rebuildé à 15:43) → comportements
   incohérents (400 partout). **Toujours redémarrer l'API après un
   rebuild** : `kill <pid>` (pattern `pgrep -f "[d]ist/main"`) puis relancer.
2. **Un `nest start --watch` (PID 56720, lancé via `npm run dev` à 14:56)
   tourne encore** : il recompile dans `dist` et tente de reprendre le port
   3001 quand l'API est arrêtée. Ne pas le confondre avec l'API de service ;
   le tuer (`kill 56719 56720`) avant les e2e pour éviter toute interférence
   (le worker BullMQ consomme les jobs de test). **A décider avec
   l'utilisateur.**
3. **`curl -b fichier` avec un fichier au format simple `nom=valeur`
   n'envoie pas les cookies** (observé). Utiliser le header explicite
   `-H "Cookie: access_token=...; tenant_id=..."`.
4. **`next build` écrase le `.next` du dev server** → dev server corrompu
   (`MODULE_NOT_FOUND`). Après un build, relancer le web en mode production
   (`next start`) ou redémarrer proprement le dev server.
5. **JWT de test** : générés via `/tmp/opencode/gen-jwt.mjs` (secret lu du
   `.env`, jamais affiché), tokens dans `/tmp/opencode/token_A.txt` et
   `token_B.txt` (⚠ `/tmp` peut être purgé au reboot — régénérer avec le
   script si besoin).
6. **Le 400 « parseur HTTP »** : un `\n` parasite dans un header
   (ex. `cut -d= -f2` sur un fichier multi-lignes) fait rejeter la requête
   par Node/llhttp en 400 brut (`Connection: close`, pas de JSON) AVANT
   Express — symptôme trompeur, l'API n'est pas en cause.
