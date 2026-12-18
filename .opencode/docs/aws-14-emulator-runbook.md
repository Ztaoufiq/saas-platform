# AWS-14 — Parité locale avec l'émulateur AWS officiel (`aws-emulator`) + smoke e2e

## Objectif

Fournir un chemin **reproductible en local (dev/test)** pour exercer les adaptateurs AWS réels du monorepo (S3 / SES) contre l'**émulateur AWS officiel** (`aws-emulator`), sans secrets et sans impacter la prod/staging.

Ce livrable couvre :
- le script projet explicite `scripts/aws-emulator-env.sh` (source-able) ;
- le bootstrap idempotent des ressources locales (`scripts/aws-emulator-bootstrap.sh`) ;
- un smoke S3+SES (`scripts/aws-emulator-smoke.sh` / `scripts/aws-emulator-smoke.mjs`) ;
- un test e2e Jest **gated** (`apps/api/test/aws-emulator.e2e-spec.ts`, désactivé par défaut).

## Limites importantes (à lire)

- **Dev/test uniquement.** L'émulateur ne prouve **NI IAM**, **NI sécurité réseau**, **NI chiffrement/KMS managé**, **NI comportement AWS réel** de bout en bout. La fidélité est variable selon les services.
- **Prod/staging : émulateur interdit.** Le bootstrap applicatif refuse `AWS_USE_EMULATOR=true` ou un `AWS_ENDPOINT_URL` en production/staging (`assertAwsConfigSafeInStrictEnv`, AWS-1). La sélection email SES refuse aussi une config SES invalide en strict env (AWS-5).
- **Ne pas présenter `emulatorctl env` comme officiel.** Le script supporté par le projet est `scripts/aws-emulator-env.sh`.
- **Pas de SQS.** La décision AWS-6 conserve BullMQ/Redis ; aucun bootstrap/smoke SQS n'est fourni.

## Prérequis

- L'émulateur AWS officiel `aws-emulator` démarré localement (endpoint HTTPS par défaut `https://127.0.0.1:9297`).
- Certificat/credentials de l'émulateur présents localement (par défaut `~/.aws/emulator/9297/` : `ca.pem`, `emulator_credentials` ou `credentials`, `config`). Le répertoire peut être surchargé via `AWS_EMULATOR_DIR`.
- Dépendances du repo installées (`npm install` à la racine) pour le fallback Node (`@aws-sdk/*` déjà déclarés dans `apps/api`).
- AWS CLI optionnel (le bootstrap l'utilise si présent, sinon fallback Node.js).

## Variables exportées par `scripts/aws-emulator-env.sh`

Le script est **source-able** et exporte / positionne :

- `AWS_USE_EMULATOR=true`
- `AWS_ENDPOINT_URL=https://127.0.0.1:9297` (surchargeable)
- `AWS_REGION` / `AWS_DEFAULT_REGION` (`eu-west-1` par défaut)
- `AWS_SHARED_CREDENTIALS_FILE` (fichier credentials de l'émulateur, si présent)
- `AWS_CONFIG_FILE` (config émulateur, si présent)
- `AWS_CA_BUNDLE` / `NODE_EXTRA_CA_CERTS` (`ca.pem` de l'émulateur, si présent)
- `AWS_EC2_METADATA_DISABLED=true`
- `AWS_DISABLE_HOST_PREFIX_INJECTION=true`
- defaults dev-only non sensibles : `AWS_S3_BUCKET=saas-assets-local`, `AWS_S3_FORCE_PATH_STYLE=true`, `SES_FROM=noreply@example.test` (surchargeables)

Il **unset** explicitement `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`, `AWS_PROFILE` pour forcer la chaîne SDK vers le fichier credentials émulateur.

## Démarrage rapide (smoke reproductible)

Dans un shell bash :

```bash
# 1) Charger l'environnement émulateur (script projet explicite)
source scripts/aws-emulator-env.sh

# 2) Créer les ressources locales (idempotent)
bash scripts/aws-emulator-bootstrap.sh

# 3) Exécuter le smoke S3 + SES
node scripts/aws-emulator-smoke.mjs
```

Ou en une commande (le script source l'env si nécessaire, puis bootstrap + smoke) :

```bash
bash scripts/aws-emulator-smoke.sh
```

Sortie attendue : lignes `[bootstrap] ... OK` puis `[smoke] S3 OK ...`, `[smoke] SES OK ...`, `[smoke] PASS`.

## Ce que fait le smoke

- **S3** : crée le bucket si absent (`AWS_S3_BUCKET`, défaut `saas-assets-local`), puis `PutObject` / `HeadObject` / `GetObject` / `DeleteObject` sur une clé `smoke/aws14-<uuid>.txt` (préfixe de smoke, hors chemins tenant/projet applicatifs). Vérifie le contenu.
- **SES** : crée/vérifie l'identité expéditeur (`SES_FROM`, défaut `noreply@example.test`), puis envoie un email simple vers `smoke-recipient@example.test`.
- **SQS** : N/A (AWS-6 a conservé BullMQ/Redis).

Le smoke utilise les clients AWS SDK v3 (`@aws-sdk/client-s3`, `@aws-sdk/client-sesv2`) avec `endpoint` + `region` issus de l'environnement, et `forcePathStyle` pour S3 (compatible émulateur).

## Lancer l'API contre l'émulateur

Après `source scripts/aws-emulator-env.sh` (et bootstrap), démarrer l'API normalement :

```bash
source scripts/aws-emulator-env.sh
export EMAIL_PROVIDER=ses
export SES_FROM="${SES_FROM:-noreply@example.test}"
# Optionnel selon le besoin local :
export AWS_S3_BUCKET="${AWS_S3_BUCKET:-saas-assets-local}"

npm run -w @saas/api dev
```

Points d'attention :
- `AWS_ENDPOINT_URL` pointe vers l'émulateur ; la résolution effective passe par `packages/shared/src/config/aws.ts` (`resolveAwsEndpointUrl`) puis le namespace `aws.*` (`buildAwsConfig`).
- Le garde `assertAwsConfigSafeInStrictEnv` (main API + worker + search) refuse cet endpoint en `production`/`staging`.
- Les credentials AWS ne sont **jamais** des clés statiques en dur : en local, la chaîne SDK lit le fichier credentials de l'émulateur (`AWS_SHARED_CREDENTIALS_FILE`) exporté par le script.

## Test e2e Jest (gated)

Un test e2e optionnel existe : `apps/api/test/aws-emulator.e2e-spec.ts`.

- **Désactivé par défaut** (`describe.skip` sauf `AWS_EMULATOR_E2E=true`).
- Ne se lance pas avec le `npm run test:e2e` standard sans la variable.
- Exécute un vrai wiring Nest (`AwsModule` + `S3ObjectStorage` + `SesEmailSender`) contre l'émulateur.

Exécution :

```bash
source scripts/aws-emulator-env.sh
bash scripts/aws-emulator-bootstrap.sh
AWS_EMULATOR_E2E=true npm run -w @saas/api test:e2e -- --runTestsByPath test/aws-emulator.e2e-spec.ts --runInBand
```

## Dépannage

- **`AWS_ENDPOINT_URL requis`** : sourcer `scripts/aws-emulator-env.sh` avant le bootstrap/smoke.
- **Erreur TLS/certificat** : vérifier `AWS_CA_BUNDLE` / `NODE_EXTRA_CA_CERTS` pointent vers le `ca.pem` de l'émulateur ; relancer le shell après `source`.
- **`node: module not found @aws-sdk/...`** : exécuter `npm install` à la racine.
- **AWS CLI absent** : le bootstrap bascule en fallback Node.js automatiquement.
- **Échec en prod/staging** : comportement attendu (fail-fast). Ne pas contourner ; utiliser les endpoints AWS managés réels.

## Sécurité / non-objectifs

- Aucun secret commité. Les adresses email sont des placeholders (`@example.test`).
- Le smoke ne valide pas les politiques IAM, les permissions S3 réelles, ni la délivrabilité SES.
- Ne pas utiliser de credentials réels ; ne pas pointer l'émulateur vers des ressources de production.
