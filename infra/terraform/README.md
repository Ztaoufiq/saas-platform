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
| `documentdb.tf`    | Cluster DocumentDB (moteur mongodb, Multi-AZ >=2, TLS, PITR, secret SM). |
| `elasticache.tf`   | Replication group ElastiCache Redis 7 (HA multi-AZ, TLS, AUTH, secret SM). |
| `s3.tf`            | Bucket assets privé + bucket/table du backend tfstate.         |
| `eks.tf`           | Cluster EKS, addons, IAM, node group privé, OIDC.              |
| `opensearch.tf`    | Domaine OpenSearch privé (VPC) pour le service search.         |
| `ecr.tf`           | Repositories ECR (api, web, search) + rétention des images.    |
| `ci-oidc.tf`       | Provider OIDC GitLab dédié à la CI + rôle IAM least-privilege (AWS-13, gated). |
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
- `redis_num_cache_clusters` (>= 2 pour la HA), `redis_parameter_group_name`,
  `redis_apply_immediately`, `redis_maintenance_window`, `redis_snapshot_window`,
  `redis_snapshot_retention_limit`, `redis_secret_recovery_window_days`.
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

## OpenSearch (service search) — production

`opensearch.tf` provisionne un domaine OpenSearch **privé en VPC** (subnets privés, SG autorisant uniquement EKS nodes/control plane sur 443), chiffrement au repos, node-to-node encryption, endpoint HTTPS/TLS 1.2, FGAC activé avec base interne d'utilisateurs (`internal_user_database_enabled`).

Comportements clés :

- **HA** : `opensearch_instance_count` (défaut 3). Si >1, zone awareness activé avec `availability_zone_count` borné au nombre de subnets privés disponibles. Dedicated masters optionnels (`opensearch_dedicated_master_enabled`, défaut true, type/count configurables).
- **Snapshots** : `snapshot_options.automated_snapshot_start_hour` (défaut 3 UTC).
- **Deletion protection** : `lifecycle { prevent_destroy = true }` (littéral statique, requis par Terraform). Pour détruire le domaine, retirer explicitement ce bloc dans un changement contrôlé avant `terraform destroy`.
- **Secrets Manager** :
  - `<name>/opensearch-admin` : credentials master (`opensearch_master_user` + mot de passe généré) pour l'administration uniquement (`opensearch_admin_secret_arn`).
  - `<name>/opensearch` : credentials **applicatifs least privilege** (`username` = `var.opensearch_app_username`, mot de passe généré) exposant notamment `ELASTICSEARCH_URL`, `ELASTICSEARCH_USER`, `ELASTICSEARCH_PASS`, `ELASTICSEARCH_INDEX`, `ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED`. Le CA TLS (si nécessaire) doit être fourni côté plateforme via `ELASTICSEARCH_TLS_CA_PATH` (montage fichier). Les mots de passe ne sont jamais exposés en outputs Terraform.
- **Bootstrap least privilege** : exécuter `scripts/opensearch-bootstrap.sh` **une fois après `apply`** depuis un réseau ayant accès au VPC (bastion/EKS) avec les creds master (secret `opensearch-admin`). Le script crée le rôle `saas_search_app` limité au pattern d'index `search_documents*` (actions data read/write + refresh/create/mapping/exists nécessaires ; **pas** de `cluster:*` admin, pas de `indices:admin/delete`), l'utilisateur interne applicatif et le role mapping. Après bootstrap, ajouter l'ARN du secret `<name>/opensearch` à `search_secrets_manager_secret_arns` pour que le rôle IRSA `search` puisse le lire (AWS-7). **Templates d'index / ISM** : le rôle applicatif est volontairement restreint (pas d'action d'administration de templates ni ISM). L'application applique le template/ISM en *best-effort* (warn si refusé) ; pour les activer réellement en production, soit accorder les actions template/ISM requises au rôle applicatif, soit appliquer template + policy ISM à l'aide des creds master (procédure d'administration, suivi AWS-13).
- Les outputs principaux liés au search : `search_endpoint`, `ecr_repository_search_url`, `opensearch_admin_secret_arn/name`, `opensearch_secret_arn/name`.

## DocumentDB (Mongo-compatible) — production

`documentdb.tf` provisionne un cluster DocumentDB **durci** : >= 2 instances (`docdb_instance_count`, writer + reader, Multi-AZ), `deletion_protection`, snapshot final déterministe (`skip_final_snapshot=false` par défaut), rétention des backups >= 7 jours (PITR), stockage chiffré, accès privé (subnets privés + SG EKS-only). Le TLS est **activé explicitement** via un parameter group (`tls=enabled`, défense en profondeur).

Les credentials sont générés (`random_password`) et stockés dans AWS Secrets Manager (`<name>/docdb`, output `docdb_secret_arn`) — jamais en output Terraform. Le secret contient l'URI et les variables `MONGO_*` (TLS, `MONGO_RETRY_WRITES=false` car DocumentDB ne supporte pas les retryable writes, `MONGO_REPLICA_SET=rs0`, `MONGO_READ_PREFERENCE=secondaryPreferred`). Le **CA bundle Amazon** (global/RDS bundle) doit être monté en fichier par la plateforme (Helm/CSI) et référencé via `MONGO_TLS_CA_PATH` (ex. `/etc/ssl/certs/global-bundle.pem`) ; `MONGO_TLS_CA_PATH` est volontairement vide dans le secret car le montage est géré côté plateforme (AWS-7).

## ElastiCache Redis (production)

`elasticache.tf` provisionne un **`aws_elasticache_replication_group`** (cluster mode désactivé) : 1 primary + au moins 1 replica (`redis_num_cache_clusters`, défaut 2), **multi-AZ + automatic failover**, **transit encryption** (`rediss://`) et **at-rest encryption**. L'authentisation repose sur un token généré par `random_password` (ASCII imprimable, pas de caractères réservés d'URI), stocké dans AWS Secrets Manager (`<name>/redis`, outputs `redis_secret_arn` / `redis_secret_name`) — jamais en output Terraform ni en clair dans le code.

Le secret contient le primary endpoint, le token (`auth_token` / `REDIS_PASSWORD`) et une URI `rediss://:<token>@host:port` (`uri` / `REDIS_URL`), ainsi que `REDIS_TLS=true` et `REDIS_TLS_REJECT_UNAUTHORIZED=true`. Les applications (API + search) consomment ces variables via Secrets Store CSI / envFrom ; ajouter l'ARN du secret aux listes `api_secrets_manager_secret_arns` et `search_secrets_manager_secret_arns` (AWS-7) pour autoriser la lecture par les rôles IRSA. Le **CA bundle Amazon** doit être monté en fichier par la plateforme et référencé par `REDIS_TLS_CA_PATH` (ex. `/etc/ssl/certs/global-bundle.pem`) : volontairement absent du secret pour ne pas injecter une valeur vide.

Côté application, `maxRetriesPerRequest` est forcé à `null` pour toutes les connexions BullMQ (workers bloquants) tandis que le cache/health utilisent une valeur finie ; les défauts locaux restent `redis://localhost:6379` sans TLS ni AUTH.


## Observabilité (AWS-12) — CloudWatch cible prod

**Cible production : CloudWatch** (logs, métriques, alarmes, SNS). `/api/v1/metrics` (Prometheus) reste le **contrat applicatif** et continue d'être exposé par l'API ; Prometheus/Grafana restent **locaux** (`infra/monitoring/`, docker-compose) et **ne sont pas déployés en prod**. Alternative non retenue en phase initiale : Amazon Managed Prometheus / Managed Grafana (surcoût + dépendance additionnelle ; réévaluable si besoin multi-cluster/fédération).

### Choix d'agent (consigné)

**Addon EKS managé `amazon-cloudwatch-observability`** (CloudWatch agent + Fluent Bit + ADOT) plutôt qu'un DaemonSet maison :

- Géré par AWS (mises à jour/compatibilité EKS), moindre charge d'exploitation.
- IRSA dédié (`system:serviceaccount:amazon-cloudwatch:cloudwatch-agent`) avec la policy managée AWS `CloudWatchAgentServerPolicy` (standard documentée pour cet addon ; couvre logs + métriques + traces de l'agent). Les actions sont bornées au rôle de l'agent (pas les workloads applicatifs).
- Activé uniquement quand `enable_cloudwatch_observability_addon=true` (défaut **false** jusqu'à AWS-13 / cluster réel), car il nécessite un cluster EKS opérationnel.

### Logs

`observability.tf` crée un log group par composant (`/${local.name}/api|search|web|worker`) via `for_each`, avec `retention_in_days = var.observability_log_retention_days` (défaut **30 jours**, valeurs CloudWatch validées) et chiffrement KMS optionnel (`observability_log_kms_key_arn`, vide = géré AWS). Rétention bornée = maîtrise des coûts.

### Métriques & alarmes

| Alarme | Source | Seuil (défaut) | Notes |
|---|---|---:|---|
| ALB `HTTPCode_Target_5XX_Count` | AWS/ApplicationELB | 10 / 5 min | Gated `enable_alb_alarms` (ALB hors TF) ; nécessite `alb_arn_suffix` + `alb_target_group_arn_suffix` |
| ALB `TargetResponseTime` p95 | AWS/ApplicationELB | 1 s | Gated `enable_alb_alarms` |
| BullMQ queue depth | Custom EMF `app_bullmq_queue_depth` (dim `Queue`) | 1000 | Une alarme par queue (`observability_bullmq_queues`, défaut = queues API enregistrées : audit,email,events,n8n,outbox,search) ; producteur = API (`CLOUDWATCH_EMF_ENABLED=true` + monitor de profondeur) |
| RDS `CPUUtilization` | AWS/RDS | 80 % | |
| RDS `DatabaseConnections` | AWS/RDS | 80 | À ajuster selon la classe d'instance |
| ElastiCache `EngineCPUUtilization` | AWS/ElastiCache | 70 % | Complète les alarmes connexions/auth/rejected existantes (AWS-10, sans action SNS) |

Toutes les alarmes (et l'état OK) notifient le topic SNS `${local.name}-observability-alerts`. Subscription email optionnelle (`alert_email`, confirmation manuelle). Dashboard `${local.name}-observability` (5xx/latence, profondeur files, RDS CPU/connexions, Redis CPU/connexions).

### IRSA CloudWatch (API)

Le hook IRSA (`enable_cloudwatch_irsa`, défaut **false**) attache au rôle API une policy least-privilege : écriture logs limitée aux ARNs des log groups (ceux créés + `cloudwatch_log_group_names` additionnels) et `cloudwatch:PutMetricData` conditionné au namespace (`cloudwatch_metrics_namespace`). Il est réservé à un usage direct API (hors agent addon). Note : l'addon EKS utilise son **propre** rôle IRSA (`cloudwatch-agent-irsa`) ; l'émission EMF applicative passe par stdout ingéré par l'agent, donc ce hook reste désactivé par défaut.

### Runbook

Voir `.opencode/docs/aws-12-observability-runbook.md` (architecture, seuils, réponse aux alertes, limites).

## Protections des ressources stateful (AWS-13)

Les ressources stateful sont protégées contre la destruction accidentelle :

- S3 (assets + tfstate) : `force_destroy = var.s3_force_destroy` (défaut `false`).
- ECR (api/web/search) : `force_delete = var.ecr_force_delete` (défaut `false`).
- RDS : `deletion_protection = true` et `skip_final_snapshot = false` par défaut
  (variables `rds_deletion_protection` / `rds_skip_final_snapshot`).
- DocumentDB : `deletion_protection = true` et `skip_final_snapshot = false` par
  défaut (variables `docdb_deletion_protection` / `docdb_skip_final_snapshot`).
- OpenSearch : `prevent_destroy = true` (littéral Terraform).

Ne positionner `s3_force_destroy`/`ecr_force_delete` à `true` que dans des
environnements éphémères (dev local/test), jamais en staging/production.

## CI GitLab via OIDC (AWS-13)

`ci-oidc.tf` crée un **provider OIDC GitLab dédié** (distinct du provider OIDC
EKS utilisé par IRSA) et un rôle IAM assumable par `id_tokens` GitLab via
`sts:AssumeRoleWithWebIdentity`. **Aucune clé AWS statique** (`AWS_ACCESS_KEY_ID`
/ `AWS_SECRET_ACCESS_KEY`) n'est requise dans la CI.

Activation (défaut `false`) :

```hcl
enable_gitlab_ci_oidc          = true
gitlab_oidc_url                = "https://gitlab.com"
gitlab_oidc_audience           = "https://gitlab.com"
gitlab_ci_project_path         = "<namespace>/<projet>"
gitlab_ci_allowed_refs         = ["main"]
# OU liste explicite (recommandé en production) :
gitlab_ci_allowed_subjects     = [
  "project_path:<namespace>/<projet>:ref_type:branch:ref:main",
]
enable_gitlab_ci_terraform_plan = true
```

Outputs à utiliser dans les variables CI GitLab :

- `gitlab_ci_role_arn` → `AWS_ROLE_ARN` (rôle à assumer par la CI).
- `gitlab_ci_oidc_provider_arn` → information (provider dédié).

La politique attachée au rôle CI est least-privilege : push ECR sur les 3
repositories du projet uniquement (`api`, `web`, `search`) + `ecr:GetAuthorizationToken`.
L'option `enable_gitlab_ci_terraform_plan` (défaut `false`) ajoute uniquement
des permissions de lecture (state S3 + lock DynamoDB + describe/list AWS) pour
un job `terraform plan` en CI (le job CI utilise `-lock=false` car la policy
de plan est read-only et ne peut pas écrire le lock DynamoDB). Le flag reste
désactivé tant que le backend et les variables de plan ne sont pas configurés.

Validation recommandée (CI ou locale selon droits) :

```bash
terraform fmt -check -recursive infra/terraform
terraform -chdir=infra/terraform init -backend=false
terraform -chdir=infra/terraform validate
terraform -chdir=infra/terraform plan -input=false  # avec credentials/role OIDC et tfvars
```
