output "cluster_name" {
  description = "Nom du cluster EKS"
  value       = aws_eks_cluster.main.name
}

output "cluster_endpoint" {
  description = "Endpoint du plan de contrôle EKS"
  value       = aws_eks_cluster.main.endpoint
}

output "oidc_provider_arn" {
  description = "ARN du provider OIDC (IRSA)"
  value       = aws_iam_openid_connect_provider.eks.arn
}

output "rds_endpoint" {
  description = "Endpoint de l'instance RDS PostgreSQL"
  value       = aws_db_instance.postgres.address
}

output "rds_port" {
  description = "Port de l'instance RDS PostgreSQL"
  value       = aws_db_instance.postgres.port
}

output "search_reader_secret_arn" {
  description = "ARN du secret Secrets Manager contenant les credentials PostgreSQL read-only du service search (à monter via CSI / envFrom)."
  value       = aws_secretsmanager_secret.search_reader.arn
}

output "search_reader_secret_name" {
  description = "Nom du secret Secrets Manager search_reader."
  value       = aws_secretsmanager_secret.search_reader.name
}

output "search_reader_username" {
  description = "Nom du rôle PostgreSQL read-only provisionné par Terraform pour le service search (vide si manage_search_reader_role=false)."
  value       = var.manage_search_reader_role ? postgresql_role.search_reader[0].name : var.search_reader_username
}

output "docdb_endpoint" {
  description = "Endpoint du cluster DocumentDB"
  value       = aws_docdb_cluster.mongo.endpoint
}

output "docdb_port" {
  description = "Port du cluster DocumentDB"
  value       = aws_docdb_cluster.mongo.port
}

output "docdb_secret_arn" {
  description = "ARN du secret Secrets Manager contenant les credentials DocumentDB (à monter via CSI / envFrom)."
  value       = aws_secretsmanager_secret.docdb.arn
}

output "docdb_secret_name" {
  description = "Nom du secret Secrets Manager DocumentDB."
  value       = aws_secretsmanager_secret.docdb.name
}

output "redis_endpoint" {
  description = "Endpoint primaire du replication group ElastiCache Redis (host:port)"
  value       = "${aws_elasticache_replication_group.redis.primary_endpoint_address}:${aws_elasticache_replication_group.redis.port}"
}

output "redis_port" {
  description = "Port du replication group ElastiCache Redis"
  value       = aws_elasticache_replication_group.redis.port
}

output "redis_secret_arn" {
  description = "ARN du secret Secrets Manager contenant l'AUTH token et les variables REDIS_* (à monter via CSI / envFrom dans l'API et le service search)."
  value       = aws_secretsmanager_secret.redis.arn
}

output "redis_secret_name" {
  description = "Nom du secret Secrets Manager ElastiCache Redis."
  value       = aws_secretsmanager_secret.redis.name
}

output "assets_bucket" {
  description = "Nom du bucket S3 privé des assets"
  value       = aws_s3_bucket.assets.id
}

output "tfstate_bucket" {
  description = "Nom du bucket S3 du backend tfstate"
  value       = aws_s3_bucket.tfstate.id
}

output "ecr_repository_api_url" {
  description = "URL du repository ECR de l'API"
  value       = aws_ecr_repository.api.repository_url
}

output "ecr_repository_web_url" {
  description = "URL du repository ECR pour l'image Web"
  value       = aws_ecr_repository.web.repository_url
}

output "search_endpoint" {
  description = "Endpoint HTTPS du domaine OpenSearch (service search)"
  value       = aws_opensearch_domain.search.endpoint
}

output "ecr_repository_search_url" {
  description = "URL du repository ECR pour l'image search"
  value       = aws_ecr_repository.search.repository_url
}

output "opensearch_admin_secret_arn" {
  description = "ARN du secret Secrets Manager contenant les credentials master OpenSearch (administration)."
  value       = aws_secretsmanager_secret.opensearch_admin.arn
}

output "opensearch_admin_secret_name" {
  description = "Nom du secret Secrets Manager OpenSearch master admin."
  value       = aws_secretsmanager_secret.opensearch_admin.name
}

output "opensearch_secret_arn" {
  description = "ARN du secret Secrets Manager contenant les credentials applicatifs OpenSearch (least privilege) pour le service search."
  value       = aws_secretsmanager_secret.opensearch_app.arn
}

output "opensearch_secret_name" {
  description = "Nom du secret Secrets Manager OpenSearch applicatif."
  value       = aws_secretsmanager_secret.opensearch_app.name
}

# --- SES (email transactionnel) ---------------------------------------------

output "ses_domain_identity_arn" {
  description = "ARN de l'identité de domaine SES (vide si non configurée)"
  value       = try(aws_sesv2_email_identity.domain[0].arn, "")
}

output "ses_email_identity_arn" {
  description = "ARN de l'identité d'adresse SES (vide si non configurée)"
  value       = try(aws_sesv2_email_identity.address[0].arn, "")
}

output "ses_dkim_tokens" {
  description = "Tokens DKIM à publier en CNAME <token>._domainkey.<domaine>"
  value       = try(aws_sesv2_email_identity.domain[0].dkim_signing_attributes[0].tokens, [])
}

output "ses_configuration_set_name" {
  description = "Nom du configuration set SES"
  value       = aws_sesv2_configuration_set.main.configuration_set_name
}

output "ses_configuration_set_arn" {
  description = "ARN du configuration set SES"
  value       = aws_sesv2_configuration_set.main.arn
}

output "ses_send_policy_arn" {
  description = "ARN de la politique IAM least-privilege ses:SendEmail (à attacher au rôle IRSA en AWS-7)"
  value       = aws_iam_policy.ses_send.arn
}

output "ses_send_policy_json" {
  description = "JSON de la politique IAM least-privilege SES"
  value       = data.aws_iam_policy_document.ses_send.json
}

# --- IRSA (AWS-7) -----------------------------------------------------------

output "api_irsa_role_arn" {
  description = "ARN du rôle IAM IRSA de l'API (à référencer dans serviceAccount.annotations eks.amazonaws.com/role-arn)."
  value       = aws_iam_role.api_irsa.arn
}

output "api_irsa_role_name" {
  description = "Nom du rôle IAM IRSA de l'API."
  value       = aws_iam_role.api_irsa.name
}

output "search_irsa_role_arn" {
  description = "ARN du rôle IAM IRSA du service search (partagé search-api/search-worker)."
  value       = aws_iam_role.search_irsa.arn
}

output "search_irsa_role_name" {
  description = "Nom du rôle IAM IRSA du service search."
  value       = aws_iam_role.search_irsa.name
}

output "api_secrets_read_policy_arn" {
  description = "ARN de la policy Secrets Manager (lecture) attachée au rôle API (vide si aucun secret ARN fourni)."
  value       = try(aws_iam_policy.api_secrets_read[0].arn, "")
}

output "search_secrets_read_policy_arn" {
  description = "ARN de la policy Secrets Manager (lecture) attachée au rôle search (vide si aucun secret ARN fourni)."
  value       = try(aws_iam_policy.search_secrets_read[0].arn, "")
}

output "api_s3_assets_policy_arn" {
  description = "ARN de la policy S3 assets least-privilege attachée au rôle API."
  value       = aws_iam_policy.api_s3_assets.arn
}

output "secrets_manager_rotation_enabled" {
  description = "État du placeholder de rotation Secrets Manager (AWS-7)."
  value       = var.enable_secrets_manager_rotation
}

# --- Observabilité (AWS-12) -------------------------------------------------

output "observability_log_group_names" {
  description = "Noms des log groups CloudWatch par composant (api/search/web/worker)."
  value       = { for k, lg in aws_cloudwatch_log_group.components : k => lg.name }
}

output "observability_log_group_arns" {
  description = "ARNs des log groups CloudWatch par composant."
  value       = { for k, lg in aws_cloudwatch_log_group.components : k => lg.arn }
}

output "observability_alerts_topic_arn" {
  description = "ARN du topic SNS d'alerting observabilité."
  value       = aws_sns_topic.observability_alerts.arn
}

output "observability_alerts_topic_name" {
  description = "Nom du topic SNS d'alerting observabilité."
  value       = aws_sns_topic.observability_alerts.name
}

output "observability_dashboard_name" {
  description = "Nom du dashboard CloudWatch."
  value       = aws_cloudwatch_dashboard.main.dashboard_name
}

output "cloudwatch_observability_addon_role_arn" {
  description = "ARN du rôle IRSA de l'addon amazon-cloudwatch-observability (vide si addon désactivé)."
  value       = try(aws_iam_role.cloudwatch_agent_irsa[0].arn, "")
}

# --- GitLab CI OIDC (AWS-13) ------------------------------------------------

output "gitlab_ci_oidc_provider_arn" {
  description = "ARN du provider OIDC GitLab dédié à la CI (vide si enable_gitlab_ci_oidc=false)."
  value       = try(aws_iam_openid_connect_provider.gitlab_ci[0].arn, "")
}

output "gitlab_ci_role_arn" {
  description = "ARN du rôle IAM à assumer depuis GitLab CI via id_tokens (AWS_ROLE_ARN ; vide si désactivé)."
  value       = try(aws_iam_role.gitlab_ci[0].arn, "")
}

output "gitlab_ci_role_name" {
  description = "Nom du rôle IAM GitLab CI (vide si désactivé)."
  value       = try(aws_iam_role.gitlab_ci[0].name, "")
}
