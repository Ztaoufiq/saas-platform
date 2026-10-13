# Infrastructure Terraform — SaaS multi-tenant (AWS)

Ce dossier déclare l'infrastructure AWS de production de la plateforme :

| Fichier            | Contenu                                                        |
| ------------------ | -------------------------------------------------------------- |
| `versions.tf`      | Versions requises (Terraform >= 1.5, providers AWS ~> 5.0).    |
| `backend.tf`       | Backend S3 + table DynamoDB (verrouillage du state).           |
| `main.tf`          | Provider AWS + tags communs.                                   |
| `variables.tf`     | Variables (region, environment, tailles d'instances, etc.).    |
| `vpc.tf`           | VPC, 2 AZ, sous-réseaux public/privé, IGW, NAT, routage.       |
| `security-groups.tf` | SGs EKS, bases de données, OpenSearch (jamais 0.0.0.0/0).      |
| `rds.tf`           | Instance RDS PostgreSQL 16 (privée).                           |
| `documentdb.tf`    | Cluster DocumentDB (moteur mongodb).                           |
| `elasticache.tf`   | Cluster ElastiCache Redis 7.                                   |
| `s3.tf`            | Bucket assets privé + bucket/table du backend tfstate.         |
| `eks.tf`           | Cluster EKS, addons, IAM, node group privé, OIDC.              |
| `opensearch.tf`    | Domaine OpenSearch privé (VPC) pour le service search.         |
| `ecr.tf`           | Repositories ECR (api, web, search) + rétention des images.    |
| `outputs.tf`       | Outputs utiles (endpoints, noms de buckets, URLs ECR).         |

## Prérequis

- Terraform >= 1.5 et AWS CLI.
- Credentials AWS via variables d'environnement (`AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`) ou profil (`AWS_PROFILE`).
  **Jamais** de credentials dans les fichiers commités.

## Initialisation (backend S3 + verrouillage)

Le state est stocké sur S3 et verrouillé via DynamoDB (`backend.tf`). Les
valeurs par défaut sont des placeholders : fournissez les vraies valeurs à
l'init, sans les commiter :

```bash
terraform init \
  -backend-config="bucket=mon-bucket-tfstate" \
  -backend-config="region=eu-west-1" \
  -backend-config="dynamodb_table=saas-tfstate-lock"
```

> **Premier déploiement :** le bucket et la table DynamoDB doivent exister.
> Soit créez-les manuellement, soit appliquez une première fois ce dépôt avec
> un state local (`terraform init -backend=false`) avant de basculer sur le
> backend distant.

## Plan & apply

```bash
terraform validate
terraform plan -var-file=environments/dev.tfvars   # si présent
terraform apply -var-file=environments/dev.tfvars
```

Les valeurs sensibles (mots de passe des bases) sont **générées par
`random_password`** : elles n'apparaissent jamais en clair dans le dépôt.
Elles sont toutefois présentes dans le state : il faut donc un backend
chiffré (S3 `encrypt = true`, activé dans `backend.tf`).

## Politique des secrets

- **Aucun secret en dur** dans les fichiers Terraform : uniquement des
  variables à renseigner ou des valeurs générées (`random_password`).
- Les mots de passe RDS / DocumentDB sont générés et stockés dans le state
  (chiffré S3).
- Pour les applications : les credentials sont exposés aux pods EKS via
  **AWS Secrets Manager + EKS Secrets Store CSI driver** (voir
  `infra/helm/api/`, `SecretProviderClass`). Le rôle IAM du service account
  (IRSA, provider OIDC exposé en output) lit le secret AWS ; il n'est jamais
  commité.
- `JWT_SECRET`, `OAUTH_CLIENT_SECRET`, `MONGO_URI`, `POSTGRES_PASSWORD` :
  toujours en variables d'environnement ou en AWS Secrets Manager, jamais dans
  un fichier versionné.

## Variables principales

Voir `variables.tf`. En particulier :

- `region` (défaut `eu-west-1`), `environment` (défaut `dev`).
- `eks_cluster_version` : à ajuster selon les versions supportées AWS.
- `eks_public_access_cidrs` : à restreindre en production (accès kubectl).
- `rds_instance_class`, `docdb_instance_class`, `redis_node_type` : tailles.
- `nat_gateway_per_az` : `false` en démo (1 NAT partagé), `true` en prod.

## Déploiement des applications

1. Récupérer les endpoints : `terraform output`.
2. Mettre les endpoints dans les valeurs Helm (`infra/helm/`).
3. Stocker les secrets dans AWS Secrets Manager.
4. Déployer avec Helm (voir `infra/helm/README.md`).

## Rôle PostgreSQL read-only `search_reader`

Le service `apps/search` accède à PostgreSQL en lecture seule via le rôle `search_reader`. Ce rôle est **créé par la migration API** `1700000000007-CreateSearchReaderRole` (présente dans `apps/api/src/migrations/`).

Prérequis :
- Le compte master RDS (`var.db_username`) doit disposer des droits `CREATEROLE` (accordé par le superuser RDS). C'est requis pour que la migration puisse créer le rôle `search_reader`.
- Le mot de passe du rôle `search_reader` doit être fourni via la variable d'environnement `SEARCH_READER_PASSWORD` (stockée dans AWS Secrets Manager / SecretProviderClass côté Helm), **jamais en clair** dans le code ou dans Terraform.

**Choix important** : aucun provider PostgreSQL n'est configuré dans Terraform. Le RDS étant privé et non joignable depuis le runner CI/Terraform, la création du rôle `search_reader` est volontairement portée par les migrations TypeORM de l'API. Cela évite tout accès réseau depuis le runner vers la base privée et s'aligne sur le pattern existant (migrations versionnées).

Les outputs principaux liés au search : `search_endpoint` (endpoint HTTPS OpenSearch) et `ecr_repository_search_url` (repository ECR de l'image search). Le mot de passe master OpenSearch (`search_master_password`) est généré via `random_password` (state chiffré S3). Il doit être poussé dans AWS Secrets Manager sous la clé `ELASTICSEARCH_PASS` (avec `ELASTICSEARCH_USER = var.opensearch_master_user`) pour être consommé par le Secret CSI `search-secrets`.
