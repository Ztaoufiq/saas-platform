# Cluster ElastiCache Redis (7.x), privé, sans mots de passe en dur :
# l'accès est restreint par security group (noeuds EKS uniquement).

resource "aws_elasticache_subnet_group" "private" {
  name       = "${local.name}-redis-subnet"
  subnet_ids = aws_subnet.private[*].id

  tags = local.tags
}

resource "aws_elasticache_cluster" "redis" {
  cluster_id                 = "${local.name}-redis"
  engine                     = "redis"
  engine_version             = var.redis_engine_version
  node_type                  = var.redis_node_type
  num_cache_nodes            = 1
  parameter_group_name       = "default.redis7"
  port                       = 6379
  subnet_group_name          = aws_elasticache_subnet_group.private.name
  security_group_ids         = [aws_security_group.redis.id]
  snapshot_retention_limit   = 1
  auto_minor_version_upgrade = true

  tags = local.tags
}
