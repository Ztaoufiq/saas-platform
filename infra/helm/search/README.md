# Chart Helm — Search (`infra/helm/search`)

Chart de déploiement du service de recherche (`apps/search`) sur Kubernetes/EKS.
Il déploie deux workloads partageant la même image/config/secret :

- `search-api` (HTTP, port 3003, probes `/api/v1/metrics`)
- `search-worker` (BullMQ consumer, sans port HTTP)

## Sécurité / secrets

- **Aucun secret en clair** dans `values.yaml` ni dans les templates.
- Variables sensibles via `env.secretRefName` (`envFrom.secretRef`), partagé par
  l'API et le worker.
- `secretsStore.enabled=true` crée un `SecretProviderClass` (Secrets Store CSI /
  AWS Secrets Manager) qui synchronise les clés déclarées vers le Secret K8s.
- IRSA : `serviceAccount.annotations.eks.amazonaws.com/role-arn` =
  output Terraform `search_irsa_role_arn` (service account partagé).

## Valeurs importantes

- `env.configMap` : config non sensible (endpoints, index, tuning). La
  résolution tenant est imposée côté code (pas de secret/config tenant).
- `env.secretRefName` : Secret K8s (ES/PG/JWT/Mongo credentials).
- `secretsStore.*` : CSI optionnel (désactivé par défaut).
- `image.repository` / `image.tag` : image search (ECR).

## Commandes (validation statique)

```bash
helm lint infra/helm/search
helm template search infra/helm/search > /tmp/search-rendered.yaml
helm template search infra/helm/search \
  --set secretsStore.enabled=true \
  --set secretsStore.awsSecretsManager.secretArn=arn:aws:secretsmanager:eu-west-1:111111111111:secret:demo \
  --set secretsStore.awsSecretsManager.region=eu-west-1 > /tmp/search-rendered-csi.yaml
```

> Validation locale sans binaires `helm`/`terraform` : revue YAML/HCL statique.
> Ne pas injecter de secrets réels.
