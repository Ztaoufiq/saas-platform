# Observabilité AWS (AWS-12) — CloudWatch cible prod (ADR-AWS-03).
#
# - Logs : log groups CloudWatch par composant (rétention bornée).
# - Métriques custom : EMF émis par l'API (namespace var.cloudwatch_metrics_namespace).
# - Alarmes : ALB 5xx/latence (gated, ARN ALB hors Terraform), profondeur files
#   BullMQ (EMF), santé DB (RDS + ElastiCache). Toutes -> SNS.
# - Agent EKS : addon managé amazon-cloudwatch-observability (CloudWatch agent +
#   Fluent Bit + ADOT) via IRSA dédié. Gated (défaut false, cluster réel/AWS-13).
#
# /api/v1/metrics (Prometheus) reste le contrat applicatif ; Prometheus/Grafana
# restent locaux (non déployés en prod).

locals {
  observability_log_groups = {
    api    = "/${local.name}/api"
    search = "/${local.name}/search"
    web    = "/${local.name}/web"
    worker = "/${local.name}/worker"
  }
}

resource "aws_cloudwatch_log_group" "components" {
  for_each = local.observability_log_groups

  name              = each.value
  retention_in_days = var.observability_log_retention_days
  kms_key_id        = trimspace(var.observability_log_kms_key_arn) != "" ? trimspace(var.observability_log_kms_key_arn) : null

  tags = merge(local.tags, {
    Name      = "${local.name}-${each.key}-logs"
    Component = each.key
  })
}

# --- Alerting (SNS) ---------------------------------------------------------

resource "aws_sns_topic" "observability_alerts" {
  name = "${local.name}-observability-alerts"

  tags = merge(local.tags, {
    Name      = "${local.name}-observability-alerts"
    Component = "observability"
  })
}

resource "aws_sns_topic_subscription" "observability_alerts_email" {
  count = trimspace(var.alert_email) != "" ? 1 : 0

  topic_arn = aws_sns_topic.observability_alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# --- Alarmes ALB (gated — ARNs ALB fournis explicitement) -------------------

resource "aws_cloudwatch_metric_alarm" "alb_target_5xx" {
  count = var.enable_alb_alarms ? 1 : 0

  alarm_name          = "${local.name}-alb-target-5xx"
  alarm_description   = "ALB target 5xx elevated on ${local.name} (check API health/logs)."
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_Target_5XX_Count"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.alb_5xx_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = var.alb_target_group_arn_suffix
  }

  alarm_actions = [aws_sns_topic.observability_alerts.arn]
  ok_actions    = [aws_sns_topic.observability_alerts.arn]

  lifecycle {
    precondition {
      condition     = trimspace(var.alb_arn_suffix) != "" && trimspace(var.alb_target_group_arn_suffix) != ""
      error_message = "enable_alb_alarms=true requires alb_arn_suffix and alb_target_group_arn_suffix."
    }
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "alb_target_latency_p95" {
  count = var.enable_alb_alarms ? 1 : 0

  alarm_name          = "${local.name}-alb-target-latency-p95"
  alarm_description   = "ALB target p95 latency elevated on ${local.name}."
  namespace           = "AWS/ApplicationELB"
  metric_name         = "TargetResponseTime"
  extended_statistic  = "p95"
  period              = 300
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = var.alb_latency_p95_seconds_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = var.alb_target_group_arn_suffix
  }

  alarm_actions = [aws_sns_topic.observability_alerts.arn]
  ok_actions    = [aws_sns_topic.observability_alerts.arn]

  lifecycle {
    precondition {
      condition     = trimspace(var.alb_arn_suffix) != "" && trimspace(var.alb_target_group_arn_suffix) != ""
      error_message = "enable_alb_alarms=true requires alb_arn_suffix and alb_target_group_arn_suffix."
    }
  }

  tags = local.tags
}

# --- Alarmes profondeur de files BullMQ (métrique custom EMF) ---------------
# Le producteur est l'API (PromClientMetricsCollector, EMF opt-in
# CLOUDWATCH_EMF_ENABLED=true). Dimension: Queue.

resource "aws_cloudwatch_metric_alarm" "bullmq_queue_depth" {
  for_each = toset(var.observability_bullmq_queues)

  alarm_name          = "${local.name}-bullmq-queue-depth-${each.value}"
  alarm_description   = "BullMQ queue '${each.value}' depth above ${var.bullmq_queue_depth_threshold} on ${local.name} (consumer lag/failure)."
  namespace           = var.cloudwatch_metrics_namespace
  metric_name         = "app_bullmq_queue_depth"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  datapoints_to_alarm = 2
  threshold           = var.bullmq_queue_depth_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    Queue = each.value
  }

  alarm_actions = [aws_sns_topic.observability_alerts.arn]
  ok_actions    = [aws_sns_topic.observability_alerts.arn]

  tags = merge(local.tags, { Queue = each.value })
}

# --- Alarmes santé DB (RDS) -------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "rds_cpu_utilization" {
  alarm_name          = "${local.name}-rds-cpu-utilization"
  alarm_description   = "RDS CPU utilization high on ${local.name} (saturation/risk of latency)."
  namespace           = "AWS/RDS"
  metric_name         = "CPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = var.rds_cpu_utilization_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    DBInstanceIdentifier = aws_db_instance.postgres.id
  }

  alarm_actions = [aws_sns_topic.observability_alerts.arn]
  ok_actions    = [aws_sns_topic.observability_alerts.arn]

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "rds_database_connections" {
  alarm_name          = "${local.name}-rds-database-connections"
  alarm_description   = "RDS database connections high on ${local.name} (connection exhaustion risk)."
  namespace           = "AWS/RDS"
  metric_name         = "DatabaseConnections"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = var.rds_database_connections_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    DBInstanceIdentifier = aws_db_instance.postgres.id
  }

  alarm_actions = [aws_sns_topic.observability_alerts.arn]
  ok_actions    = [aws_sns_topic.observability_alerts.arn]

  tags = local.tags
}

# --- Alarmes santé DB (ElastiCache) -----------------------------------------
# Complémentaire aux alarmes existantes elasticache.tf (auth/rejected/connections)
# qui ne portent pas d'actions SNS pour ne pas modifier AWS-10.

resource "aws_cloudwatch_metric_alarm" "redis_engine_cpu_utilization" {
  alarm_name          = "${local.name}-redis-engine-cpu-utilization"
  alarm_description   = "ElastiCache Redis engine CPU high on ${local.name} (saturation/latency risk)."
  namespace           = "AWS/ElastiCache"
  metric_name         = "EngineCPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = var.redis_engine_cpu_utilization_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    ReplicationGroupId = aws_elasticache_replication_group.redis.id
  }

  alarm_actions = [aws_sns_topic.observability_alerts.arn]
  ok_actions    = [aws_sns_topic.observability_alerts.arn]

  tags = local.tags
}

# --- Dashboard --------------------------------------------------------------

resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = "${local.name}-observability"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "ALB target 5xx / p95 latency (when enabled)"
          region  = var.region
          stat    = "Sum"
          period  = 300
          view    = "timeSeries"
          metrics = var.enable_alb_alarms ? [
            ["AWS/ApplicationELB", "HTTPCode_Target_5XX_Count", "LoadBalancer", var.alb_arn_suffix, "TargetGroup", var.alb_target_group_arn_suffix, { "stat" : "Sum", "label" : "target-5xx" }],
            [".", "TargetResponseTime", ".", ".", ".", ".", { "stat" : "p95", "label" : "latency-p95" }]
          ] : []
          annotations = { horizontal = [] }
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          title  = "BullMQ queue depth (EMF, per queue)"
          region = var.region
          stat   = "Maximum"
          period = 300
          view   = "timeSeries"
          metrics = [
            for q in var.observability_bullmq_queues :
            [var.cloudwatch_metrics_namespace, "app_bullmq_queue_depth", "Queue", q, { "label" : q }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 12
        height = 6
        properties = {
          title  = "RDS CPU / connections"
          region = var.region
          period = 300
          view   = "timeSeries"
          metrics = [
            ["AWS/RDS", "CPUUtilization", "DBInstanceIdentifier", aws_db_instance.postgres.id, { "stat" : "Average", "label" : "cpu" }],
            [".", "DatabaseConnections", ".", ".", { "stat" : "Average", "label" : "connections" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 6
        width  = 12
        height = 6
        properties = {
          title  = "Redis engine CPU / connections"
          region = var.region
          period = 300
          view   = "timeSeries"
          metrics = [
            ["AWS/ElastiCache", "EngineCPUUtilization", "ReplicationGroupId", aws_elasticache_replication_group.redis.id, { "stat" : "Average", "label" : "engine-cpu" }],
            [".", "CurrConnections", ".", ".", { "stat" : "Average", "label" : "connections" }]
          ]
        }
      }
    ]
  })
}

# --- Addon EKS amazon-cloudwatch-observability (gated) ---------------------
# Choix (ADR-AWS-03) : addon EKS managé (CloudWatch agent + Fluent Bit + ADOT)
# plutôt qu'un DaemonSet maison. IRSA dédié (service account amazon-cloudwatch/
# cloudwatch-agent) avec la policy managée AWS CloudWatchAgentServerPolicy.
# Activation différée (enable_cloudwatch_observability_addon=false par défaut)
# jusqu'à AWS-13 / cluster réel.

data "aws_iam_policy_document" "cloudwatch_agent_irsa_assume_role" {
  count = var.enable_cloudwatch_observability_addon ? 1 : 0

  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.eks.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.oidc_provider_issuer}:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.oidc_provider_issuer}:sub"
      values   = ["system:serviceaccount:amazon-cloudwatch:cloudwatch-agent"]
    }
  }
}

resource "aws_iam_role" "cloudwatch_agent_irsa" {
  count = var.enable_cloudwatch_observability_addon ? 1 : 0

  name               = "${local.name}-cloudwatch-agent-irsa"
  description        = "IRSA role for EKS addon amazon-cloudwatch-observability (cloudwatch-agent)."
  assume_role_policy = data.aws_iam_policy_document.cloudwatch_agent_irsa_assume_role[0].json

  tags = merge(local.tags, {
    Name      = "${local.name}-cloudwatch-agent-irsa"
    Component = "observability"
  })
}

resource "aws_iam_role_policy_attachment" "cloudwatch_agent_server" {
  count = var.enable_cloudwatch_observability_addon ? 1 : 0

  role       = aws_iam_role.cloudwatch_agent_irsa[0].name
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/CloudWatchAgentServerPolicy"
}

resource "aws_eks_addon" "cloudwatch_observability" {
  count = var.enable_cloudwatch_observability_addon ? 1 : 0

  cluster_name             = aws_eks_cluster.main.name
  addon_name               = "amazon-cloudwatch-observability"
  service_account_role_arn = aws_iam_role.cloudwatch_agent_irsa[0].arn

  resolve_conflicts_on_create = "OVERWRITE"
  resolve_conflicts_on_update = "OVERWRITE"

  depends_on = [
    aws_iam_role_policy_attachment.cloudwatch_agent_server,
  ]

  tags = merge(local.tags, {
    Name      = "${local.name}-cloudwatch-observability"
    Component = "observability"
  })
}
