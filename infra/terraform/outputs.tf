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

output "docdb_endpoint" {
  description = "Endpoint du cluster DocumentDB"
  value       = aws_docdb_cluster.mongo.endpoint
}

output "docdb_port" {
  description = "Port du cluster DocumentDB"
  value       = aws_docdb_cluster.mongo.port
}

output "redis_endpoint" {
  description = "Endpoint du cluster ElastiCache Redis"
  value       = "${aws_elasticache_cluster.redis.cache_nodes[0].address}:${aws_elasticache_cluster.redis.cache_nodes[0].port}"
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

output "search_master_password" {
  description = "Mot de passe master OpenSearch (à synchroniser dans AWS Secrets Manager)"
  value       = random_password.opensearch_master.result
  sensitive   = true
}
