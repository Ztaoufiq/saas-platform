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
  description = "Nombre d'instances OpenSearch"
  type        = number
  default     = 1
}

variable "opensearch_volume_size" {
  description = "Taille du volume EBS OpenSearch (en GiB)"
  type        = number
  default     = 10
}

variable "opensearch_master_user" {
  description = "Nom d'utilisateur master OpenSearch (internal user database)"
  type        = string
  default     = "saas-search-admin"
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
