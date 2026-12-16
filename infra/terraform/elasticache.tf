# Cluster ElastiCache Redis (7.x) privé, haute disponibilité et durci (AWS-10).
#
# - Replication group (cluster mode désactivé) : 1 primary + >= 1 replica,
#   multi-AZ + automatic failover.
# - Transit encryption (rediss://) + at-rest encryption + AUTH token.
# - Accès réseau restreint aux noeuds EKS (subnets privés + SG dédié).
# - Auth token généré par random_password (printable ASCII, sans caractères
#   réservés d'URI) et stocké dans AWS Secrets Manager, jamais en output.

resource "random_password" "redis" {
  length      = 32
  special     = false
  min_lower   = 1
  min_upper   = 1
  min_numeric = 1

  keepers = {
    rotation = var.environment
  }
}

resource "aws_elasticache_subnet_group" "private" {
  name       = "${local.name}-redis-subnet"
  subnet_ids = aws_subnet.private[*].id

  tags = local.tags
}

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id = "${local.name}-redis"
  description          = "HA Redis (private) for ${local.name}"

  engine         = "redis"
  engine_version = var.redis_engine_version
  node_type      = var.redis_node_type
  port           = 6379

  # Cluster mode désactivé : un primary + des replicas pour le failover.
  num_cache_clusters         = var.redis_num_cache_clusters
  parameter_group_name       = var.redis_parameter_group_name
  automatic_failover_enabled = true
  multi_az_enabled           = true

  # Chiffrement transit + repos et AUTH (token Secrets Manager).
  transit_encryption_enabled = true
  at_rest_encryption_enabled = true
  auth_token                 = random_password.redis.result

  subnet_group_name  = aws_elasticache_subnet_group.private.name
  security_group_ids = [aws_security_group.redis.id]

  auto_minor_version_upgrade = true
  apply_immediately          = var.redis_apply_immediately
  maintenance_window         = var.redis_maintenance_window
  snapshot_window            = var.redis_snapshot_window
  snapshot_retention_limit   = var.redis_snapshot_retention_limit

  tags = local.tags
}

# ---------------------------------------------------------------------------
# Credentials ElastiCache dans AWS Secrets Manager (jamais en output Terraform).
# Le secret expose le primary endpoint, le token AUTH et une URI rediss://
# prête à injecter (env REDIS_* pour l'API et le service search via CSI/envFrom).
# Le CA bundle Amazon est monté en fichier par la plateforme (Helm/CSI) et
# référencé par REDIS_TLS_CA_PATH : volontairement absent du secret pour ne pas
# injecter une valeur vide.
# ---------------------------------------------------------------------------

resource "aws_secretsmanager_secret" "redis" {
  name                    = "${local.name}/redis"
  description             = "ElastiCache Redis credentials for ${local.name} (TLS + AUTH)."
  recovery_window_in_days = var.redis_secret_recovery_window_days

  tags = merge(local.tags, {
    Name      = "${local.name}/redis"
    Component = "redis"
  })
}

resource "aws_secretsmanager_secret_version" "redis" {
  secret_id = aws_secretsmanager_secret.redis.id

  secret_string = jsonencode({
    engine     = "redis"
    host       = aws_elasticache_replication_group.redis.primary_endpoint_address
    port       = aws_elasticache_replication_group.redis.port
    auth_token = random_password.redis.result
    scheme     = "rediss"
    uri        = "rediss://:${urlencode(random_password.redis.result)}@${aws_elasticache_replication_group.redis.primary_endpoint_address}:${aws_elasticache_replication_group.redis.port}"
    env = {
      REDIS_HOST                    = aws_elasticache_replication_group.redis.primary_endpoint_address
      REDIS_PORT                    = tostring(aws_elasticache_replication_group.redis.port)
      REDIS_PASSWORD                = random_password.redis.result
      REDIS_TLS                     = "true"
      REDIS_TLS_REJECT_UNAUTHORIZED = "true"
      REDIS_URL                     = "rediss://:${urlencode(random_password.redis.result)}@${aws_elasticache_replication_group.redis.primary_endpoint_address}:${aws_elasticache_replication_group.redis.port}"
    }
  })
}

# CloudWatch alarms scoped to the replication group. Alarm actions (SNS/Slack)
# are intentionally left to AWS-12 so the alerting topology stays in one place.
locals {
  redis_alarm_dimensions = {
    ReplicationGroupId = aws_elasticache_replication_group.redis.id
  }
}

resource "aws_cloudwatch_metric_alarm" "redis_auth_failures" {
  alarm_name          = "${local.name}-redis-auth-failures"
  alarm_description   = "Redis AUTH failures on ${local.name} (possible credential or client misconfiguration)."
  namespace           = "AWS/ElastiCache"
  metric_name         = "AuthenticationFailures"
  dimensions          = local.redis_alarm_dimensions
  period              = 300
  statistic           = "Sum"
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  evaluation_periods  = 1
  datapoints_to_alarm = 1
  treat_missing_data  = "notBreaching"

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_rejected_connections" {
  alarm_name          = "${local.name}-redis-rejected-connections"
  alarm_description   = "Redis rejected connections on ${local.name} (maxclients reached)."
  namespace           = "AWS/ElastiCache"
  metric_name         = "RejectedConnections"
  dimensions          = local.redis_alarm_dimensions
  period              = 300
  statistic           = "Sum"
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  treat_missing_data  = "notBreaching"

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_high_connections" {
  alarm_name          = "${local.name}-redis-high-connections"
  alarm_description   = "Redis client connections above ${var.redis_connection_alarm_threshold} on ${local.name}."
  namespace           = "AWS/ElastiCache"
  metric_name         = "CurrConnections"
  dimensions          = local.redis_alarm_dimensions
  period              = 300
  statistic           = "Average"
  comparison_operator = "GreaterThanThreshold"
  threshold           = var.redis_connection_alarm_threshold
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  treat_missing_data  = "notBreaching"

  tags = local.tags
}
