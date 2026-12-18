# Chart Helm — API (`infra/helm/api`)

Chart de déploiement de l'API NestJS (`apps/api`) sur Kubernetes/EKS.

## Contenu

- `Deployment` API + `Service` + `ConfigMap` (non sensible)
- `ServiceAccount` (IRSA optionnel via annotations)
- `SecretProviderClass` (Secrets Store CSI / AWS Secrets Manager) optionnel
- `Job` de migration DB (hook `pre-install,pre-upgrade`) optionnel

## Sécurité / secrets

- **Aucun secret en clair** dans `values.yaml` ni dans les templates.
- Les variables sensibles sont injectées via `env.secretRefName` (`envFrom.secretRef`).
- Quand `secretsStore.enabled=true`, le chart crée un `SecretProviderClass` qui
  synchronise des clés AWS Secrets Manager vers le Secret Kubernetes nommé
  `env.secretRefName` (driver Secrets Store CSI + provider AWS requis).
- IRSA : renseigner `serviceAccount.annotations.eks.amazonaws.com/role-arn`
  avec l'output Terraform `api_irsa_role_arn`. La policy de lecture Secrets
  Manager est exposée par `api_secrets_read_policy_arn`.

## Migrations DB

`migration.enabled=true` (défaut) crée un Job hook Helm qui exécute :

```sh
node apps/api/scripts/migrate.js run
```

Le Job réutilise la même image que l'API, le même `ConfigMap`, le même Secret
(`envFrom`) et le même `serviceAccountName` (IRSA/CSI). Un ServiceAccount
temporaire contrôlé par le hook est créé avant le Job quand
`serviceAccount.create=true` ; le ServiceAccount du chart est réconcilié
ensuite. Les migrations TypeORM sont idempotentes (les migrations déjà
appliquées sont ignorées).

Prérequis image : l'image API doit contenir `apps/api/dist-migrations/` et
`apps/api/scripts/migrate.js` (voir `docker/api/Dockerfile`).

## Valeurs importantes

- `env.configMap` : config non sensible (ConfigMap). Inclut `CLOUDWATCH_EMF_ENABLED=false` (AWS-12, opt-in).
- `env.secretRefName` : nom du Secret Kubernetes contenant les secrets applicatifs.
- `secretsStore.*` : synchronisation CSI optionnelle (désactivée par défaut).
- `migration.*` : contrôle du Job de migration.
- `image.repository` / `image.tag` : image API (ECR).

## Commandes (validation statique)

```bash
helm lint infra/helm/api
helm template api infra/helm/api > /tmp/api-rendered.yaml
helm template api infra/helm/api \
  --set secretsStore.enabled=true \
  --set secretsStore.awsSecretsManager.secretArn=arn:aws:secretsmanager:eu-west-1:111111111111:secret:demo \
  --set secretsStore.awsSecretsManager.region=eu-west-1 > /tmp/api-rendered-csi.yaml
```

> Les binaires `helm`/`terraform` peuvent ne pas être disponibles localement ;
> la CI exécute des validations lint/template. Ne pas injecter de secrets réels.
