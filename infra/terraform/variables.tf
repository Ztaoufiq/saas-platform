variable "region" {
  description = "Région AWS"
  type        = string
  default     = "eu-west-1"
}

variable "environment" {
  description = "Environnement (dev, staging, prod)"
  type        = string
  default     = "dev"
}

variable "project_name" {
  description = "Nom du projet, utilisé comme préfixe des ressources"
  type        = string
  default     = "saas-monorepo"
}

variable "vpc_cidr" {
  description = "CIDR du VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "azs" {
  description = "Zones de disponibilité (2 au minimum)"
  type        = list(string)
  default     = ["eu-west-1a", "eu-west-1b"]
}

variable "nat_gateway_per_az" {
  description = "Un NAT gateway par AZ (haute dispo, coûteux) ou un seul partagé (démo)"
  type        = bool
  default     = false
}

# --- Bases de données -------------------------------------------------------

variable "db_username" {
  description = "Utilisateur administrateur des bases (PostgreSQL et DocumentDB)"
  type        = string
  default     = "saas"
}

variable "db_name" {
  description = "Nom de la base PostgreSQL"
  type        = string
  default     = "saas"
}

variable "rds_instance_class" {
  description = "Classe d'instance RDS PostgreSQL"
  type        = string
  default     = "db.t4g.small"
}

variable "rds_engine_version" {
  description = "Version moteur PostgreSQL (famille 16)"
  type        = string
  default     = "16.4"
}

variable "rds_allocated_storage" {
  description = "Stockage alloué RDS (GiB)"
  type        = number
  default     = 20
}

variable "rds_multi_az" {
  description = "Active le Multi-AZ RDS (haute disponibilité). true recommandé en production."
  type        = bool
  default     = true
}

variable "rds_deletion_protection" {
  description = "Protège l'instance RDS contre la suppression accidentelle."
  type        = bool
  default     = true
}

variable "rds_skip_final_snapshot" {
  description = "Sauter le snapshot final à la suppression. false recommandé en production."
  type        = bool
  default     = false
}

variable "rds_apply_immediately" {
  description = "Appliquer les changements RDS immédiatement (sinon fenêtre de maintenance)."
  type        = bool
  default     = false
}

variable "rds_backup_retention_period" {
  description = "Rétention des backups RDS en jours (PITR). >= 7 recommandé."
  type        = number
  default     = 7

  validation {
    condition     = var.rds_backup_retention_period >= 7 && var.rds_backup_retention_period <= 35
    error_message = "rds_backup_retention_period doit être entre 7 et 35 jours (PITR)."
  }
}

variable "rds_backup_window" {
  description = "Fenêtre de backup RDS (UTC)"
  type        = string
  default     = "03:00-04:00"
}

variable "rds_maintenance_window" {
  description = "Fenêtre de maintenance RDS (UTC)"
  type        = string
  default     = "sun:04:00-sun:05:00"
}

variable "rds_parameter_group_family" {
  description = "Famille du parameter group PostgreSQL"
  type        = string
  default     = "postgres16"
}

variable "rds_ca_cert_identifier" {
  description = "Identifiant du certificat CA RDS (TLS). Laisser null pour le défaut provider/AWS."
  type        = string
  default     = null
}

variable "search_reader_username" {
  description = "Nom du rôle PostgreSQL read-only utilisé par le service search."
  type        = string
  default     = "search_reader"

  validation {
    condition     = can(regex("^[a-z_][a-z0-9_]{0,62}$", var.search_reader_username))
    error_message = "search_reader_username doit être un identifiant PostgreSQL valide (snake_case)."
  }
}

variable "search_reader_secret_recovery_window_days" {
  description = "Délai de recovery du secret Secrets Manager search_reader (0 pour suppression immédiate en dev)."
  type        = number
  default     = 7

  validation {
    condition     = var.search_reader_secret_recovery_window_days == 0 || (var.search_reader_secret_recovery_window_days >= 7 && var.search_reader_secret_recovery_window_days <= 30)
    error_message = "search_reader_secret_recovery_window_days doit valoir 0 ou être compris entre 7 et 30."
  }
}

variable "manage_search_reader_role" {
  description = "Crée le rôle/grants PostgreSQL search_reader via le provider postgresql. Mettre false lors du 1er apply bootstrap (RDS pas encore joignable) puis true au 2e apply depuis un runner ayant accès réseau à RDS."
  type        = bool
  default     = true
}

variable "docdb_instance_class" {
  description = "Classe d'instance DocumentDB"
  type        = string
  default     = "db.t3.medium"
}

variable "docdb_engine_version" {
  description = "Version moteur DocumentDB (moteur mongodb)"
  type        = string
  default     = "5.0.0"
}

variable "docdb_instance_count" {
  description = "Nombre d'instances DocumentDB (>=2 recommandé: 1 writer + >=1 reader, Multi-AZ). "
  type        = number
  default     = 2

  validation {
    condition     = var.docdb_instance_count >= 2 && var.docdb_instance_count <= 16
    error_message = "docdb_instance_count doit être entre 2 et 16 (Multi-AZ / HA). "
  }
}

variable "docdb_parameter_group_family" {
  description = "Famille du parameter group DocumentDB"
  type        = string
  default     = "docdb5.0"
}

variable "docdb_deletion_protection" {
  description = "Protège le cluster DocumentDB contre la suppression accidentelle."
  type        = bool
  default     = true
}

variable "docdb_skip_final_snapshot" {
  description = "Sauter le snapshot final à la suppression. false recommandé en production."
  type        = bool
  default     = false
}

variable "docdb_apply_immediately" {
  description = "Appliquer les changements DocumentDB immédiatement (sinon fenêtre de maintenance)."
  type        = bool
  default     = false
}

variable "docdb_backup_retention_period" {
  description = "Rétention des backups DocumentDB en jours (PITR). >= 7 recommandé."
  type        = number
  default     = 7

  validation {
    condition     = var.docdb_backup_retention_period >= 7 && var.docdb_backup_retention_period <= 35
    error_message = "docdb_backup_retention_period doit être entre 7 et 35 jours (PITR)."
  }
}

variable "docdb_backup_window" {
  description = "Fenêtre de backup DocumentDB (UTC)"
  type        = string
  default     = "04:00-05:00"
}

variable "docdb_maintenance_window" {
  description = "Fenêtre de maintenance DocumentDB (UTC)"
  type        = string
  default     = "sun:05:00-sun:06:00"
}

variable "docdb_secret_recovery_window_days" {
  description = "Délai de recovery du secret Secrets Manager DocumentDB (0 pour suppression immédiate en dev)."
  type        = number
  default     = 7

  validation {
    condition     = var.docdb_secret_recovery_window_days == 0 || (var.docdb_secret_recovery_window_days >= 7 && var.docdb_secret_recovery_window_days <= 30)
    error_message = "docdb_secret_recovery_window_days doit valoir 0 ou être compris entre 7 et 30."
  }
}

variable "redis_node_type" {
  description = "Type de noeud ElastiCache Redis"
  type        = string
  default     = "cache.t3.micro"
}

variable "redis_engine_version" {
  description = "Version moteur ElastiCache Redis"
  type        = string
  default     = "7.1"
}

variable "redis_num_cache_clusters" {
  description = "Nombre de noeuds du replication group Redis (1 primary + replicas). >= 2 requis pour le multi-AZ / automatic failover (mode cluster désactivé)."
  type        = number
  default     = 2

  validation {
    condition     = var.redis_num_cache_clusters >= 2 && var.redis_num_cache_clusters <= 6
    error_message = "redis_num_cache_clusters doit être entre 2 et 6 (HA multi-AZ, cluster mode off)."
  }
}

variable "redis_parameter_group_name" {
  description = "Parameter group ElastiCache Redis (famille redis7)"
  type        = string
  default     = "default.redis7"
}

variable "redis_apply_immediately" {
  description = "Appliquer les changements ElastiCache immédiatement (sinon fenêtre de maintenance)."
  type        = bool
  default     = false
}

variable "redis_maintenance_window" {
  description = "Fenêtre de maintenance ElastiCache Redis (UTC)"
  type        = string
  default     = "sun:06:00-sun:07:00"
}

variable "redis_snapshot_window" {
  description = "Fenêtre de snapshot ElastiCache Redis (UTC)"
  type        = string
  default     = "01:00-02:30"
}

variable "redis_snapshot_retention_limit" {
  description = "Rétention des snapshots Redis (jours). >= 1 requis quand les snapshots sont activés."
  type        = number
  default     = 7

  validation {
    condition     = var.redis_snapshot_retention_limit >= 1 && var.redis_snapshot_retention_limit <= 35
    error_message = "redis_snapshot_retention_limit doit être entre 1 et 35 jours."
  }
}

variable "redis_secret_recovery_window_days" {
  description = "Délai de recovery du secret Secrets Manager Redis (0 pour suppression immédiate en dev)."
  type        = number
  default     = 7

  validation {
    condition     = var.redis_secret_recovery_window_days == 0 || (var.redis_secret_recovery_window_days >= 7 && var.redis_secret_recovery_window_days <= 30)
    error_message = "redis_secret_recovery_window_days doit valoir 0 ou être compris entre 7 et 30."
  }
}

variable "redis_connection_alarm_threshold" {
  description = "Seuil d'alarme CloudWatch sur CurrConnections (connexions client Redis)."
  type        = number
  default     = 4000

  validation {
    condition     = var.redis_connection_alarm_threshold > 0
    error_message = "redis_connection_alarm_threshold doit être strictement positif."
  }
}

# --- EKS --------------------------------------------------------------------

variable "eks_cluster_version" {
  description = "Version Kubernetes du cluster EKS (ajuster selon les versions supportées AWS)"
  type        = string
  default     = "1.31"
}

variable "eks_public_access_cidrs" {
  description = "CIDRs autorisés sur l'endpoint public EKS (accès kubectl). Restreindre en production."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "node_group_instance_types" {
  description = "Type(s) d'instance des noeuds EKS"
  type        = list(string)
  default     = ["t3.medium"]
}

variable "node_desired_size" {
  description = "Nombre de noeuds souhaité"
  type        = number
  default     = 2
}

variable "node_min_size" {
  description = "Nombre minimum de noeuds"
  type        = number
  default     = 2
}

variable "node_max_size" {
  description = "Nombre maximum de noeuds"
  type        = number
  default     = 4
}

variable "node_disk_size" {
  description = "Taille du disque des noeuds (Go)"
  type        = number
  default     = 30
}

# --- S3 / ECR ---------------------------------------------------------------

variable "assets_bucket_name" {
  description = "Nom du bucket S3 privé (unique globalement AWS). Valeur par défaut dérivée du projet/env."
  type        = string
  default     = null
}

variable "tfstate_bucket_name" {
  description = "Nom du bucket S3 du backend tfstate (doit correspondre à backend.tf)"
  type        = string
  default     = "saas-monorepo-tfstate"
}

variable "ecr_image_retention_count" {
  description = "Nombre d'images conservées par repository ECR"
  type        = number
  default     = 10
}

# --- Protections des ressources stateful (AWS-13) ---------------------------

variable "s3_force_destroy" {
  description = "Autorise la destruction des buckets S3 (assets + tfstate) même s'ils ne sont pas vides. Garder false en production/staging (safety)."
  type        = bool
  default     = false
}

variable "ecr_force_delete" {
  description = "Autorise la suppression des repositories ECR même s'ils contiennent des images. Garder false en production/staging (safety)."
  type        = bool
  default     = false
}

# --- Bastion (optionnel) ----------------------------------------------------

variable "bastion_allowed_cidrs" {
  description = "CIDRs autorisés en SSH sur le bastion (liste vide = bastion désactivé)"
  type        = list(string)
  default     = []
}

# --- Search (OpenSearch) -----------------------------------------------------

variable "opensearch_engine_version" {
  description = "Version du moteur OpenSearch"
  type        = string
  default     = "OpenSearch_2.13"
}

variable "opensearch_instance_type" {
  description = "Type d'instance OpenSearch"
  type        = string
  default     = "t3.small.search"
}

variable "opensearch_instance_count" {
  description = "Nombre d'instances OpenSearch (multi-AZ recommandé >=3 en production)"
  type        = number
  default     = 3
}

variable "opensearch_volume_size" {
  description = "Taille du volume EBS OpenSearch (en GiB)"
  type        = number
  default     = 10
}

variable "opensearch_master_user" {
  description = "Nom d'utilisateur master OpenSearch (internal user database) — réservé à l'administration"
  type        = string
  default     = "saas-search-admin"
}

variable "opensearch_dedicated_master_enabled" {
  description = "Active des dedicated master nodes OpenSearch (recommandé en production)."
  type        = bool
  default     = true
}

variable "opensearch_dedicated_master_type" {
  description = "Type d'instance des dedicated master nodes OpenSearch."
  type        = string
  default     = "t3.small.search"
}

variable "opensearch_dedicated_master_count" {
  description = "Nombre de dedicated master nodes (doit être impair, >=3 recommandé)."
  type        = number
  default     = 3

  validation {
    condition     = var.opensearch_dedicated_master_count >= 3 && var.opensearch_dedicated_master_count % 2 == 1
    error_message = "opensearch_dedicated_master_count doit être un nombre impair >= 3 (ex. 3)."
  }
}

variable "opensearch_snapshot_start_hour" {
  description = "Heure UTC de démarrage des snapshots automatiques OpenSearch (0-23)."
  type        = number
  default     = 3

  validation {
    condition     = var.opensearch_snapshot_start_hour >= 0 && var.opensearch_snapshot_start_hour <= 23
    error_message = "opensearch_snapshot_start_hour doit être entre 0 et 23."
  }
}

variable "opensearch_app_username" {
  description = "Nom de l'utilisateur applicatif OpenSearch (least privilege) créé via le bootstrap script."
  type        = string
  default     = "saas_search_app"
}

variable "opensearch_app_index" {
  description = "Nom d'index utilisé par l'application search (doit correspondre au pattern autorisé, ex. search_documents)."
  type        = string
  default     = "search_documents"
}

# --- SES (email transactionnel) ---------------------------------------------

variable "ses_domain" {
  description = "Domaine vérifié dans SES (ex: example.com). Vide = pas d'identité de domaine créée."
  type        = string
  default     = ""
}

variable "ses_from_address" {
  description = "Adresse expéditrice SES (SES_FROM). Sert d'identité d'adresse quand ses_create_domain_identity=false."
  type        = string
  default     = ""
}

variable "ses_configuration_set_name" {
  description = "Nom du configuration set SES (vide = <project_name>-<environment>)."
  type        = string
  default     = ""
}

variable "ses_create_domain_identity" {
  description = "Crée une identité de domaine SES (Easy DKIM). false = identité d'adresse SES à la place."
  type        = bool
  default     = true
}

# --- IRSA / Secrets Manager (AWS-7) -----------------------------------------

variable "api_service_account_namespace" {
  description = "Namespace Kubernetes du service account API (trust policy IRSA)."
  type        = string
  default     = "default"
}

variable "api_service_account_name" {
  description = "Nom du service account Kubernetes API (trust policy IRSA)."
  type        = string
  default     = "api"
}

variable "search_service_account_namespace" {
  description = "Namespace Kubernetes du service account search (trust policy IRSA, partagé api/worker)."
  type        = string
  default     = "default"
}

variable "search_service_account_name" {
  description = "Nom du service account Kubernetes search (trust policy IRSA, partagé api/worker)."
  type        = string
  default     = "search"
}

variable "api_secrets_manager_secret_arns" {
  description = "ARNs des secrets AWS Secrets Manager lisibles par l'API (GetSecretValue/DescribeSecret). Liste explicite, jamais '*'. Contenu des secrets géré hors Terraform/CSI."
  type        = list(string)
  default     = []

  validation {
    condition = alltrue([
      for arn in var.api_secrets_manager_secret_arns :
      can(regex("^arn:[^:]+:secretsmanager:[a-z0-9-]+:[0-9]{12}:secret:.+", arn))
    ])
    error_message = "Chaque entrée doit être un ARN Secrets Manager complet (arn:<partition>:secretsmanager:<region>:<account>:secret:<name>)."
  }
}

variable "search_secrets_manager_secret_arns" {
  description = "ARNs des secrets AWS Secrets Manager lisibles par le service search (GetSecretValue/DescribeSecret). Liste explicite, jamais '*'. Contenu des secrets géré hors Terraform/CSI."
  type        = list(string)
  default     = []

  validation {
    condition = alltrue([
      for arn in var.search_secrets_manager_secret_arns :
      can(regex("^arn:[^:]+:secretsmanager:[a-z0-9-]+:[0-9]{12}:secret:.+", arn))
    ])
    error_message = "Chaque entrée doit être un ARN Secrets Manager complet (arn:<partition>:secretsmanager:<region>:<account>:secret:<name>)."
  }
}

variable "api_s3_object_prefix" {
  description = "Préfixe objet S3 autorisé pour l'API (ex: tenants/). Vide = bucket entier (déconseillé)."
  type        = string
  default     = "tenants/"
}

variable "enable_secrets_manager_rotation" {
  description = "Active le placeholder de rotation Secrets Manager (AWS-7). La rotation réelle (Lambda/planification par secret) est à câbler en tâche dédiée (AWS-8/AWS-9)."
  type        = bool
  default     = false
}

# --- CloudWatch / observabilité (AWS-12) ------------------------------------

variable "enable_cloudwatch_irsa" {
  description = "Attache une policy CloudWatch least-privilege au rôle IRSA API (écriture logs/EMF PutMetricData). Réservé à un usage direct API (hors agent addon) ; désactivé par défaut."
  type        = bool
  default     = false
}

variable "cloudwatch_log_group_names" {
  description = "Noms de log groups CloudWatch additionnels autorisés en écriture (complément des log groups créés par observability.tf). Liste explicite."
  type        = list(string)
  default     = []
}

variable "cloudwatch_metrics_namespace" {
  description = "Namespace CloudWatch autorisé pour PutMetricData (métriques EMF custom) et utilisé par les alarmes queue depth."
  type        = string
  default     = "saas-platform"
}

variable "observability_log_retention_days" {
  description = "Rétention des log groups CloudWatch (jours). Valeurs CloudWatch valides uniquement."
  type        = number
  default     = 30

  validation {
    condition     = contains([1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922, 3288, 3653], var.observability_log_retention_days)
    error_message = "observability_log_retention_days doit être une valeur de rétention CloudWatch valide (ex. 30, 90, 365, 3653)."
  }
}

variable "observability_log_kms_key_arn" {
  description = "ARN KMS optionnel pour chiffrer les log groups CloudWatch (vide = chiffrement géré AWS par défaut)."
  type        = string
  default     = ""
}

variable "alert_email" {
  description = "Adresse email optionnelle abonnée au topic SNS d'alerting (confirmation manuelle requise). Vide = aucune subscription."
  type        = string
  default     = ""
}

variable "enable_alb_alarms" {
  description = "Active les alarmes ALB 5xx/latence. Requiert alb_arn_suffix et alb_target_group_arn_suffix (ALB créé hors de ce Terraform, ex. via ingress controller). "
  type        = bool
  default     = false
}

variable "alb_arn_suffix" {
  description = "ARN suffix de l'ALB (dimension CloudWatch LoadBalancer, ex. app/my-alb/1234567890abcdef). Requis si enable_alb_alarms=true."
  type        = string
  default     = ""
}

variable "alb_target_group_arn_suffix" {
  description = "ARN suffix du target group ALB (dimension CloudWatch TargetGroup, ex. targetgroup/my-tg/1234567890abcdef). Requis si enable_alb_alarms=true."
  type        = string
  default     = ""
}

variable "alb_5xx_threshold" {
  description = "Seuil d'alarme sur le nombre de réponses 5xx cible ALB (somme sur 5 min)."
  type        = number
  default     = 10

  validation {
    condition     = var.alb_5xx_threshold >= 0
    error_message = "alb_5xx_threshold doit être >= 0."
  }
}

variable "alb_latency_p95_seconds_threshold" {
  description = "Seuil d'alarme sur la latence p95 cible ALB en secondes."
  type        = number
  default     = 1

  validation {
    condition     = var.alb_latency_p95_seconds_threshold > 0
    error_message = "alb_latency_p95_seconds_threshold doit être strictement positif."
  }
}

variable "observability_bullmq_queues" {
  description = "Files BullMQ surveillées (alarme profondeur) — métrique custom EMF app_bullmq_queue_depth dimension Queue. Doit correspondre aux queues réellement enregistrées/échantillonnées par l'API."
  type        = list(string)
  default     = ["audit", "email", "events", "n8n", "outbox", "search"]
}

variable "bullmq_queue_depth_threshold" {
  description = "Seuil d'alarme de profondeur (messages) par file BullMQ."
  type        = number
  default     = 1000

  validation {
    condition     = var.bullmq_queue_depth_threshold > 0
    error_message = "bullmq_queue_depth_threshold doit être strictement positif."
  }
}

variable "rds_cpu_utilization_threshold" {
  description = "Seuil d'alarme CPU RDS (pourcentage). "
  type        = number
  default     = 80

  validation {
    condition     = var.rds_cpu_utilization_threshold > 0 && var.rds_cpu_utilization_threshold <= 100
    error_message = "rds_cpu_utilization_threshold doit être entre 1 et 100."
  }
}

variable "rds_database_connections_threshold" {
  description = "Seuil d'alarme sur le nombre de connexions RDS (Average). Adapter à la classe d'instance."
  type        = number
  default     = 80

  validation {
    condition     = var.rds_database_connections_threshold > 0
    error_message = "rds_database_connections_threshold doit être strictement positif."
  }
}

variable "redis_engine_cpu_utilization_threshold" {
  description = "Seuil d'alarme EngineCPUUtilization ElastiCache Redis (pourcentage). "
  type        = number
  default     = 70

  validation {
    condition     = var.redis_engine_cpu_utilization_threshold > 0 && var.redis_engine_cpu_utilization_threshold <= 100
    error_message = "redis_engine_cpu_utilization_threshold doit être entre 1 et 100."
  }
}

variable "enable_cloudwatch_observability_addon" {
  description = "Installe l'addon EKS managé amazon-cloudwatch-observability (CloudWatch agent + Fluent Bit + ADOT). Désactivé par défaut jusqu'au cluster réel/AWS-13."
  type        = bool
  default     = false
}

# --- SQS IRSA (hook AWS-6, désactivé par défaut) ----------------------------

variable "enable_sqs_irsa" {
  description = "Attache une policy SQS least-privilege au rôle IRSA API. Réservé à AWS-6 (décision SQS/SNS) ; aucune ressource SQS créée."
  type        = bool
  default     = false
}

variable "sqs_queue_arns" {
  description = "ARNs des files SQS autorisées si enable_sqs_irsa=true (AWS-6). Liste explicite, jamais '*'."
  type        = list(string)
  default     = []

  validation {
    condition = alltrue([
      for arn in var.sqs_queue_arns :
      can(regex("^arn:[^:]+:sqs:[a-z0-9-]+:[0-9]{12}:.+", arn))
    ])
    error_message = "Chaque entrée doit être un ARN SQS complet (arn:<partition>:sqs:<region>:<account>:<queue>)."
  }
}

# --- GitLab CI OIDC (AWS-13) ------------------------------------------------

variable "enable_gitlab_ci_oidc" {
  description = "Crée un provider OIDC GitLab dédié + un rôle CI assumable via GitLab id_tokens (distinct du provider OIDC EKS)."
  type        = bool
  default     = false
}

variable "gitlab_oidc_url" {
  description = "URL/issuer du provider OIDC GitLab (par défaut https://gitlab.com)."
  type        = string
  default     = "https://gitlab.com"
}

variable "gitlab_oidc_audience" {
  description = "Audience attendue dans le token GitLab id_tokens (à faire correspondre au champ aud du job CI)."
  type        = string
  default     = "https://gitlab.com"
}

variable "gitlab_ci_project_path" {
  description = "Chemin du projet GitLab (namespace/project) utilisé pour construire la valeur sub par défaut quand aucune liste explicite n'est fournie."
  type        = string
  default     = ""
}

variable "gitlab_ci_allowed_refs" {
  description = "Refs GitLab autorisées à assumer le rôle CI (utilisées pour construire les sub par défaut)."
  type        = list(string)
  default     = ["main"]
}

variable "gitlab_ci_allowed_subjects" {
  description = "Liste explicite des valeurs sub OIDC GitLab autorisées. Si vide, construite depuis gitlab_ci_project_path + gitlab_ci_allowed_refs."
  type        = list(string)
  default     = []
}

variable "enable_gitlab_ci_terraform_plan" {
  description = "Attache au rôle CI une policy read-only pour terraform plan (state S3 + DynamoDB + describe/list AWS)."
  type        = bool
  default     = false
}

variable "gitlab_ci_max_session_duration" {
  description = "Durée maximale (secondes) de la session STS du rôle CI GitLab."
  type        = number
  default     = 3600

  validation {
    condition     = var.gitlab_ci_max_session_duration >= 3600 && var.gitlab_ci_max_session_duration <= 43200
    error_message = "gitlab_ci_max_session_duration doit être entre 3600 et 43200 secondes."
  }
}
