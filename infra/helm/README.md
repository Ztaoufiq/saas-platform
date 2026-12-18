# Charts Helm — API & Web (SaaS multi-tenant)

Deux charts applicatifs déployés sur EKS :

| Chart | Description                                        |
| ----- | -------------------------------------------------- |
| `api` | API NestJS (port 3001), ConfigMap + Secret env, CSI |
| `search` | Service search (search-api HTTP port 3003 + search-worker BullMQ), ConfigMap + Secret env, CSI |
| `web` | Frontend Next.js (port 3000), ConfigMap            |

## Prérequis

- Cluster EKS provisionné (`infra/terraform`) et `kubectl` configuré.
- Images poussées vers ECR (job `docker` du pipeline, branche `main`).
- Ingress controller installé pour activer l'ingress (ex. nginx, ALB).

## Installation

```bash
helm install api ./infra/helm/api \
  --namespace saas --create-namespace \
  --set image.tag=<sha-commit> \
  --set image.repository=<ACCOUNT>.dkr.ecr.<REGION>.amazonaws.com/saas-monorepo-api \
  --set env.configMap.POSTGRES_HOST=<rds-endpoint> \
  --set env.configMap.REDIS_HOST=<redis-endpoint> \
  --set env.configMap.WEB_APP_URL=https://app.example.com

helm install web ./infra/helm/web \
  --namespace saas \
  --set image.tag=<sha-commit> \
  --set image.repository=<ACCOUNT>.dkr.ecr.<REGION>.amazonaws.com/saas-monorepo-web

helm install search ./infra/helm/search \
  --namespace saas \
  --set image.tag=<sha-commit> \
  --set image.repository=<ACCOUNT>.dkr.ecr.<REGION>.amazonaws.com/saas-monorepo-search \
  --set env.configMap.ELASTICSEARCH_URL=https://<opensearch-endpoint> \
  --set env.configMap.REDIS_HOST=<redis-endpoint> \
  --set env.configMap.POSTGRES_RO_HOST=<rds-endpoint>
```

**Secrets CSI (search)** : le chart `search` attend un Secret Kubernetes nommé par `env.secretRefName` (défaut `search-secrets`) contenant `ELASTICSEARCH_USER`, `ELASTICSEARCH_PASS`, `POSTGRES_RO_PASSWORD`, `JWT_SECRET`, `MONGO_URI`. Lorsque `secretsStore.enabled=true`, la `SecretProviderClass` est rendue depuis AWS Secrets Manager (`secretsStore.awsSecretsManager.secretArn` / `region`) ; aucun secret n'apparaît en clair dans les valeurs Helm.

Ou via un fichier de valeurs par environnement (`--values infra/helm/api/values.prod.yaml`).

## Secrets — AWS Secrets Manager + EKS Secrets Store CSI

Le chart `api` attend un Secret Kubernetes nommé par `env.secretRefName`
(par défaut `api-secrets`) contenant les clés sensibles :
`POSTGRES_USER`, `POSTGRES_PASSWORD`, `MONGO_URI`, `JWT_SECRET`,
`OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_AUTHORIZATION_URL`,
`OAUTH_TOKEN_URL`, `OAUTH_USERINFO_URL`, `OAUTH_REDIRECT_URI`.

Deux modes possibles :

1. **Avec le driver Secrets Store CSI** (recommandé) : installez
   [`secrets-store-csi-driver`](https://secrets-store-csi-driver.sigs.k8s.io)
   et son provider AWS, créez le secret dans AWS Secrets Manager, donnez au
   service account le rôle IRSA qui le lit, puis :
   ```bash
   helm upgrade api ./infra/helm/api --set secretsStore.enabled=true \
     --set secretsStore.awsSecretsManager.secretArn=arn:aws:secretsmanager:eu-west-1:123456789012:secret:saas/api/prod \
     --set secretsStore.awsSecretsManager.region=eu-west-1
   ```
   La `SecretProviderClass` (template `secret-provider-class.yaml`) est alors
   rendue et le driver synchronise les clés dans le Secret consommé par le pod.
   Aucun secret n'apparaît en clair dans les valeurs Helm.

2. **Sans le driver** : créez le Secret manuellement (ou via votre pipeline) :
   ```bash
   kubectl -n saas create secret generic api-secrets \
     --from-literal=POSTGRES_PASSWORD=... \
     --from-literal=MONGO_URI=... \
     --from-literal=JWT_SECRET=...
   ```

## Valeurs importantes

- `image.repository` / `image.tag` : image ECR à déployer.
- `env.configMap.*` : variables non sensibles (endpoints, ports, URLs).
- `env.secretRefName` : nom du Secret contenant les variables sensibles.
- `secretsStore.*` : activation + configuration du driver CSI.
- `ingress.*` : exposition publique (désactivé par défaut).
- `autoscaling.*` : HPA (désactivé par défaut).

## Migrations DB (chart API)

Le chart `api` exécute un Job Helm hook (`pre-install,pre-upgrade`) qui lance
les migrations TypeORM via `node apps/api/scripts/migrate.js run` avec la même
image, le même ConfigMap/Secret et le même service account que l'API. Ce job
est activé par défaut (`migration.enabled=true`) ; les migrations étant
idempotentes, il peut être exécuté à chaque upgrade. Voir
`infra/helm/api/README.md` pour les options (`backoffLimit`,
`activeDeadlineSeconds`, `resources`) et la désactivation éventuelle.

L'image API doit inclure `apps/api/dist-migrations/` et le script de migration
(voir `docker/api/Dockerfile`).

## IRSA / Secrets Store

- API : renseigner `serviceAccount.annotations.eks.amazonaws.com/role-arn` avec
  l'output Terraform `api_irsa_role_arn`.
- Search : renseigner la même annotation avec `search_irsa_role_arn` (service
  account partagé search-api/search-worker).
- Les policies de lecture Secrets Manager sont exposées par
  `api_secrets_read_policy_arn` / `search_secrets_read_policy_arn`.
- `secretsStore.enabled` reste `false` par défaut : les charts fonctionnent
  avec un Secret Kubernetes préexistant (`env.secretRefName`).

## Smoke tests runtime

`scripts/smoke-runtime.sh` effectue des checks HTTP read-only (API health,
search metrics) sans secret. Exemple :

```bash
API_BASE_URL=https://api.example.com \
SEARCH_BASE_URL=https://search.example.com \
./scripts/smoke-runtime.sh
```

Un job CI `smoke` (manuel, `allow_failure: true`) exécute ce script avec des
URLs fournies par variables.

## Probes

Le chart `api` pointe ses probes sur `/api/v1/health` (`values.yaml`,
`probes.path`) ; le chart `search` utilise `/api/v1/metrics`.

## Note `NEXT_PUBLIC_*`

Les variables `NEXT_PUBLIC_*` du web sont **injectées au build** de l'image
(ARG `NEXT_PUBLIC_API_URL` dans `docker/web/Dockerfile`, renseigné par la
variable CI `WEB_API_URL`). La ConfigMap du chart web est conservée comme
source de vérité, mais ne recompile pas le bundle Next.js.
