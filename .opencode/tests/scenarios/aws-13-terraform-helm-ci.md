# Scénario — AWS-13 Finalisation Terraform/Helm/CI

## Objectif

Finaliser le socle IaC/déploiement sans secrets : protections des ressources
stateful, job de migration Helm, complétion ConfigMap/CSI, CI GitLab OIDC
(sans clés AWS statiques), validation Terraform/Helm et smoke tests HTTP.

## Périmètre

- **Terraform** : `s3.tf` (`force_destroy` via variable, défaut `false`), `ecr.tf`
  (`force_delete` via variable, défaut `false`), `ci-oidc.tf` (provider OIDC
  GitLab dédié + rôle CI gated, trust `aud`/`sub`, policy ECR push least-privilege,
  policy plan read-only optionnelle), variables/outputs/README.
- **Helm** : chart `api` (job hook de migration + SA hook, ConfigMap
  `CLOUDWATCH_EMF_ENABLED=false`, `CLOUDWATCH_METRICS_NAMESPACE=saas-platform`,
  README), chart `search` (README CSI/IRSA), README global.
- **Image API** : `docker/api/Dockerfile` compile/copie `dist-migrations/` et
  `scripts/migrate.js` pour exécuter les migrations dans l'image runtime.
- **CI GitLab** : stage `infra` (`terraform:validate`, `helm:lint`,
  `terraform:plan` manuel), `id_tokens` + STS `AssumeRoleWithWebIdentity`
  pour `docker`/`terraform:plan`, job `smoke` manuel.
- **Smoke** : `scripts/smoke-runtime.sh` (API `/api/v1/health`, search
  `/api/v1/metrics`, sans secret, URLs configurables).

## Cas nominaux

1. **Défauts sûrs** : `s3_force_destroy=false`, `ecr_force_delete=false`,
   `enable_gitlab_ci_oidc=false`, `enable_gitlab_ci_terraform_plan=false`,
   `migration.enabled=true`, `secretsStore.enabled=false`,
   `CLOUDWATCH_EMF_ENABLED=false`.
2. **Migration Helm** : `helm install/upgrade api` exécute le Job hook avant
   les manifests ; le Job utilise la même image, le même `envFrom`
   (ConfigMap + Secret), le même service account et monte CSI uniquement si
   `secretsStore.enabled=true`. Les migrations idempotentes ne réappliquent pas
   les versions déjà enregistrées.
3. **CI OIDC** : le job `docker` (main) obtient `GITLAB_OIDC_TOKEN` via
   `id_tokens`, appelle `sts:AssumeRoleWithWebIdentity`, puis
   `ecr:get-login-password` ; aucune clé AWS statique n'est lue.
4. **Plan Terraform** : job manuel sur main avec `AWS_ROLE_ARN` + backend
   configuré par variables (`TF_STATE_BUCKET`, `TF_STATE_KEY`, `TF_LOCK_TABLE`) ;
   `terraform plan` non bloquant (`allow_failure: true`).
5. **Smoke** : `API_BASE_URL=... SEARCH_BASE_URL=... ./scripts/smoke-runtime.sh`
   valide HTTP 2xx sur l'API et 2xx-4xx sur `/api/v1/metrics` search ;
   `SKIP_SEARCH=1` permet un check API seul.

## Cas d'erreur / sûreté

- `AWS_ROLE_ARN` ou `GITLAB_OIDC_TOKEN` absent → échec explicite du job CI
  (fail-fast), pas de repli sur des clés statiques.
- Trust policy OIDC GitLab restreinte à `aud` + liste `sub` (projet/ref) ;
  provider distinct de l'OIDC EKS (`aws_iam_openid_connect_provider.eks`).
- Ressources stateful : destruction/refus contrôlée par variables (défaut
  sûr) ; RDS/DocumentDB `skip_final_snapshot=false` et deletion protection
  inchangés.
- Secrets : uniquement références AWS Secrets Manager/Secret Kubernetes ;
  aucun secret/mot de passe/ARN de compte en clair dans les fichiers livrés.

## Non-régression

- Charts existants inchangés quand `secretsStore.enabled=false` ; image search
  et ECR CI (build 3 images) conservés.
- AWS-12 EMF reste opt-in (`false` dans ConfigMap API) ; `/api/v1/metrics`
  Prometheus inchangé.

## Validation statique exécutée

- `bash -n scripts/smoke-runtime.sh` → OK.
- Parse YAML (js-yaml) de `.gitlab-ci.yml` et des `values.yaml` API/search → OK.
- Revue HCL/Helm/templates statique (diff) → OK.

## Limites

- `terraform validate/plan`, `helm lint/template` non exécutés localement
  (binaires absents) → à exécuter en CI/review avec les outils installés.
- Aucun cluster/AWS réel : smoke tests et Job de migration non exécutés en
  environnement live.
