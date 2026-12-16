# Domaine OpenSearch pour le service search (accès privé via VPC)
# Le domaine n'est pas exposé sur Internet : accès restreint au VPC
# (security groups EKS uniquement). Taille max de domain_name ~28 chars AWS.

resource "random_password" "opensearch_master" {
  length           = 32
  special          = true
  min_lower        = 1
  min_upper        = 1
  min_numeric      = 1
  min_special      = 1
  override_special = "!#$%&*()-_=+[]{}:?"
  keepers          = { rotation = var.environment }
}

resource "random_password" "opensearch_app" {
  length           = 32
  special          = true
  min_lower        = 1
  min_upper        = 1
  min_numeric      = 1
  min_special      = 1
  override_special = "!#$%&*()-_=+[]{}:?"
  keepers          = { rotation = var.environment }
}

resource "aws_opensearch_domain" "search" {
  domain_name    = substr("${local.name}-search", 0, 28)
  engine_version = var.opensearch_engine_version

  cluster_config {
    instance_type          = var.opensearch_instance_type
    instance_count         = var.opensearch_instance_count
    zone_awareness_enabled = var.opensearch_instance_count > 1

    dedicated_master_enabled = var.opensearch_dedicated_master_enabled
    dedicated_master_type    = var.opensearch_dedicated_master_enabled ? var.opensearch_dedicated_master_type : null
    dedicated_master_count   = var.opensearch_dedicated_master_enabled ? var.opensearch_dedicated_master_count : null

    dynamic "zone_awareness_config" {
      for_each = var.opensearch_instance_count > 1 ? [1] : []
      content {
        availability_zone_count = min(var.opensearch_instance_count, length(aws_subnet.private))
      }
    }
  }

  ebs_options {
    ebs_enabled = true
    volume_type = "gp3"
    volume_size = var.opensearch_volume_size
  }

  vpc_options {
    subnet_ids         = var.opensearch_instance_count > 1 ? slice(aws_subnet.private[*].id, 0, min(var.opensearch_instance_count, length(aws_subnet.private))) : [aws_subnet.private[0].id]
    security_group_ids = [aws_security_group.opensearch.id]
  }

  encrypt_at_rest {
    enabled = true
  }

  node_to_node_encryption {
    enabled = true
  }

  domain_endpoint_options {
    enforce_https       = true
    tls_security_policy = "Policy-Min-TLS-1-2-2019-07"
  }

  snapshot_options {
    automated_snapshot_start_hour = var.opensearch_snapshot_start_hour
  }

  advanced_security_options {
    enabled                        = true
    internal_user_database_enabled = true
    master_user_options {
      master_user_name     = var.opensearch_master_user
      master_user_password = random_password.opensearch_master.result
    }
  }

  tags = local.tags

  # Deletion protection: Terraform requires a static literal here (variables
  # are not allowed in lifecycle.prevent_destroy). To destroy the domain, this
  # block must be removed in a controlled change first.
  lifecycle {
    prevent_destroy = true
  }
}

# Politique d'accès restreinte au VPC
resource "aws_opensearch_domain_policy" "search" {
  domain_name = aws_opensearch_domain.search.domain_name

  access_policies = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          AWS = "*"
        }
        Action   = "es:*"
        Resource = "${aws_opensearch_domain.search.arn}/*"
        Condition = {
          StringEquals = {
            "aws:SourceVpc" = aws_vpc.main.id
          }
        }
      }
    ]
  })
}

resource "aws_secretsmanager_secret" "opensearch_admin" {
  name        = "${local.name}/opensearch-admin"
  description = "OpenSearch master admin credentials (internal user database). Manage rotation outside Terraform."
  tags        = local.tags
}

resource "aws_secretsmanager_secret_version" "opensearch_admin" {
  secret_id = aws_secretsmanager_secret.opensearch_admin.id
  secret_string = jsonencode({
    username = var.opensearch_master_user
    password = random_password.opensearch_master.result
    endpoint = aws_opensearch_domain.search.endpoint
    url      = "https://${aws_opensearch_domain.search.endpoint}"
  })
}

resource "aws_secretsmanager_secret" "opensearch_app" {
  name        = "${local.name}/opensearch"
  description = "OpenSearch least-privilege application credentials for the search service (internal user)."
  tags        = local.tags
}

resource "aws_secretsmanager_secret_version" "opensearch_app" {
  secret_id = aws_secretsmanager_secret.opensearch_app.id
  secret_string = jsonencode({
    host                                = aws_opensearch_domain.search.endpoint
    port                                = 443
    username                            = var.opensearch_app_username
    password                            = random_password.opensearch_app.result
    index                               = var.opensearch_app_index
    ELASTICSEARCH_URL                   = "https://${aws_opensearch_domain.search.endpoint}"
    ELASTICSEARCH_USER                  = var.opensearch_app_username
    ELASTICSEARCH_PASS                  = random_password.opensearch_app.result
    ELASTICSEARCH_INDEX                 = var.opensearch_app_index
    ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED = "true"
  })
}
