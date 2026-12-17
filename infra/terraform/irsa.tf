# IRSA (IAM Roles for Service Accounts) — AWS-7.
#
# Rôles IAM assumés par les service accounts Kubernetes via le provider OIDC
# EKS existant (eks.tf / outputs.tf). Aucun secret, aucune clé statique.
#
# Portée :
# - Rôle "api"    : lecture Secrets Manager (scopée ARN) + S3 assets (scopé
#                   bucket/préfixe) + SES send (policy existante ses.tf).
# - Rôle "search" : lecture Secrets Manager (scopée ARN) uniquement ; partagé
#                   par les deployments search-api et search-worker (même SA).
#
# Hors périmètre (autres tâches) :
# - AWS-12 : observabilité CloudWatch (logs/métriques) — hook optionnel ci-dessous.
# - AWS-13 : CI GitLab OIDC (trust policy DISTINCTE du provider OIDC EKS).

data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

locals {
  oidc_provider_issuer = replace(aws_iam_openid_connect_provider.eks.url, "https://", "")

  api_sa_subject    = "system:serviceaccount:${var.api_service_account_namespace}:${var.api_service_account_name}"
  search_sa_subject = "system:serviceaccount:${var.search_service_account_namespace}:${var.search_service_account_name}"

  # Préfixe S3 limité au scope applicatif des pièces jointes (AWS-3/4a/4b).
  # Vide = bucket entier (à éviter ; préférer un préfixe explicite).
  api_s3_objects_arn = (
    trimspace(var.api_s3_object_prefix) == ""
    ? "${aws_s3_bucket.assets.arn}/*"
    : "${aws_s3_bucket.assets.arn}/${trim(var.api_s3_object_prefix, "/")}/*"
  )

  # Noms de log groups CloudWatch (AWS-12). Inclut les log groups créés par
  # observability.tf + les noms additionnels fournis explicitement (hook legacy).
  cloudwatch_log_group_arns = distinct(concat(
    [for lg in aws_cloudwatch_log_group.components : "${lg.arn}:*"],
    [
      for name in var.cloudwatch_log_group_names :
      "arn:${data.aws_partition.current.partition}:logs:${var.region}:${data.aws_caller_identity.current.account_id}:log-group:${name}:*"
    ],
  ))
}

# --- Trust policies (OIDC EKS, bornées namespace + service account) ---------

data "aws_iam_policy_document" "api_irsa_assume_role" {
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
      values   = [local.api_sa_subject]
    }
  }
}

data "aws_iam_policy_document" "search_irsa_assume_role" {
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
      values   = [local.search_sa_subject]
    }
  }
}

# --- Rôles ------------------------------------------------------------------

resource "aws_iam_role" "api_irsa" {
  name               = "${local.name}-api-irsa"
  description        = "IRSA role for the API service account (${local.api_sa_subject})."
  assume_role_policy = data.aws_iam_policy_document.api_irsa_assume_role.json

  tags = merge(local.tags, {
    Name      = "${local.name}-api-irsa"
    Component = "api"
  })
}

resource "aws_iam_role" "search_irsa" {
  name               = "${local.name}-search-irsa"
  description        = "IRSA role for the search service account (${local.search_sa_subject}), shared by search-api and search-worker."
  assume_role_policy = data.aws_iam_policy_document.search_irsa_assume_role.json

  tags = merge(local.tags, {
    Name      = "${local.name}-search-irsa"
    Component = "search"
  })
}

# --- Secrets Manager (lecture, scopée aux ARN déclarés) ---------------------
# Les ARNs sont fournis par variable (secrets existants / gérés hors TF).
# Aucun contenu de secret n'est créé ici. Le driver Secrets Store CSI (AWS-7
# Helm) lit ces secrets via ce rôle ; la valeur reste hors Terraform.

data "aws_iam_policy_document" "api_secrets_read" {
  count = length(var.api_secrets_manager_secret_arns) > 0 ? 1 : 0

  statement {
    sid    = "SecretsManagerRead"
    effect = "Allow"

    actions = [
      "secretsmanager:GetSecretValue",
      "secretsmanager:DescribeSecret",
    ]

    resources = var.api_secrets_manager_secret_arns
  }
}

resource "aws_iam_policy" "api_secrets_read" {
  count = length(var.api_secrets_manager_secret_arns) > 0 ? 1 : 0

  name        = "${local.name}-api-secrets-read"
  description = "Least-privilege Secrets Manager read for ${local.name} API (scoped ARNs)."
  policy      = data.aws_iam_policy_document.api_secrets_read[0].json

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "api_secrets_read" {
  count = length(var.api_secrets_manager_secret_arns) > 0 ? 1 : 0

  role       = aws_iam_role.api_irsa.name
  policy_arn = aws_iam_policy.api_secrets_read[0].arn
}

data "aws_iam_policy_document" "search_secrets_read" {
  count = length(var.search_secrets_manager_secret_arns) > 0 ? 1 : 0

  statement {
    sid    = "SecretsManagerRead"
    effect = "Allow"

    actions = [
      "secretsmanager:GetSecretValue",
      "secretsmanager:DescribeSecret",
    ]

    resources = var.search_secrets_manager_secret_arns
  }
}

resource "aws_iam_policy" "search_secrets_read" {
  count = length(var.search_secrets_manager_secret_arns) > 0 ? 1 : 0

  name        = "${local.name}-search-secrets-read"
  description = "Least-privilege Secrets Manager read for ${local.name} search (scoped ARNs)."
  policy      = data.aws_iam_policy_document.search_secrets_read[0].json

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "search_secrets_read" {
  count = length(var.search_secrets_manager_secret_arns) > 0 ? 1 : 0

  role       = aws_iam_role.search_irsa.name
  policy_arn = aws_iam_policy.search_secrets_read[0].arn
}

# --- S3 assets (API uniquement, bucket/préfixe scopé) -----------------------
# Requis par le port ObjectStorage / pièces jointes projet (AWS-3/4a/4b).
# ListBucket est restreint au bucket + préfixe (condition) ; actions objet
# limitées au préfixe.

data "aws_iam_policy_document" "api_s3_assets" {
  statement {
    sid    = "S3ObjectAccess"
    effect = "Allow"

    actions = [
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
      "s3:AbortMultipartUpload",
    ]

    resources = [local.api_s3_objects_arn]
  }

  statement {
    sid    = "S3ListBucketPrefix"
    effect = "Allow"

    actions = [
      "s3:ListBucket",
      "s3:GetBucketLocation",
    ]

    resources = [aws_s3_bucket.assets.arn]

    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values = [
        trimspace(var.api_s3_object_prefix) == "" ? "*" : "${trim(var.api_s3_object_prefix, "/")}/*",
        trimspace(var.api_s3_object_prefix) == "" ? "*" : trim(var.api_s3_object_prefix, "/"),
      ]
    }
  }
}

resource "aws_iam_policy" "api_s3_assets" {
  name        = "${local.name}-api-s3-assets"
  description = "Least-privilege S3 access for ${local.name} API assets (scoped bucket/prefix)."
  policy      = data.aws_iam_policy_document.api_s3_assets.json

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "api_s3_assets" {
  role       = aws_iam_role.api_irsa.name
  policy_arn = aws_iam_policy.api_s3_assets.arn
}

# --- SES (API uniquement) ----------------------------------------------------
# Réutilise la policy least-privilege existante (ses.tf) — ne pas dupliquer.

resource "aws_iam_role_policy_attachment" "api_ses_send" {
  role       = aws_iam_role.api_irsa.name
  policy_arn = aws_iam_policy.ses_send.arn
}

# --- CloudWatch Logs/Metrics (OPTIONNEL, hook AWS-12) -----------------------
# Activé uniquement si var.enable_cloudwatch_irsa=true. Les noms de log groups
# sont fournis explicitement (aucun wildcard de ressource). PutMetricData est
# conditionné au namespace CloudWatch. À activer/ajuster en AWS-12.

data "aws_iam_policy_document" "api_cloudwatch" {
  count = var.enable_cloudwatch_irsa ? 1 : 0

  dynamic "statement" {
    for_each = length(local.cloudwatch_log_group_arns) > 0 ? [1] : []

    content {
      sid    = "CloudWatchLogsWrite"
      effect = "Allow"

      actions = [
        "logs:CreateLogStream",
        "logs:DescribeLogStreams",
        "logs:PutLogEvents",
      ]

      resources = local.cloudwatch_log_group_arns
    }
  }

  statement {
    sid    = "CloudWatchPutMetricData"
    effect = "Allow"

    actions = [
      "cloudwatch:PutMetricData",
    ]

    # cloudwatch:PutMetricData ne supporte pas le scoping par ressource ;
    # la condition namespace borne l'usage.
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "cloudwatch:namespace"
      values   = [var.cloudwatch_metrics_namespace]
    }
  }
}

resource "aws_iam_policy" "api_cloudwatch" {
  count = var.enable_cloudwatch_irsa ? 1 : 0

  name        = "${local.name}-api-cloudwatch"
  description = "Least-privilege CloudWatch access for ${local.name} API (AWS-12 hook)."
  policy      = data.aws_iam_policy_document.api_cloudwatch[0].json

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "api_cloudwatch" {
  count = var.enable_cloudwatch_irsa ? 1 : 0

  role       = aws_iam_role.api_irsa.name
  policy_arn = aws_iam_policy.api_cloudwatch[0].arn
}

# --- SQS (OPTIONNEL, désactivé par défaut — hook AWS-6 uniquement) -----------
# Aucune ressource SQS n'est créée. Ce bloc n'accorde AUCUN droit tant que
# var.enable_sqs_irsa=false. Si AWS-6 retient SQS, fournir des ARNs de files
# explicites (jamais "*").

data "aws_iam_policy_document" "api_sqs" {
  count = var.enable_sqs_irsa && length(var.sqs_queue_arns) > 0 ? 1 : 0

  statement {
    sid    = "SqsConsume"
    effect = "Allow"

    actions = [
      "sqs:ReceiveMessage",
      "sqs:DeleteMessage",
      "sqs:GetQueueAttributes",
      "sqs:GetQueueUrl",
      "sqs:ChangeMessageVisibility",
    ]

    resources = var.sqs_queue_arns
  }

  statement {
    sid    = "SqsSend"
    effect = "Allow"

    actions = [
      "sqs:SendMessage",
    ]

    resources = var.sqs_queue_arns
  }
}

resource "aws_iam_policy" "api_sqs" {
  count = var.enable_sqs_irsa && length(var.sqs_queue_arns) > 0 ? 1 : 0

  name        = "${local.name}-api-sqs"
  description = "Least-privilege SQS access for ${local.name} API (AWS-6 hook, disabled by default)."
  policy      = data.aws_iam_policy_document.api_sqs[0].json

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "api_sqs" {
  count = var.enable_sqs_irsa && length(var.sqs_queue_arns) > 0 ? 1 : 0

  role       = aws_iam_role.api_irsa.name
  policy_arn = aws_iam_policy.api_sqs[0].arn
}

# --- Rotation Secrets Manager (placeholder, désactivé par défaut) ------------
# La rotation automatique complète (Lambda de rotation, permissions
# secretsmanager:RotateSecret, planification) est hors scope AWS-7 et dépend
# de la nature de chaque secret (RDS/DocumentDB gérés en AWS-8/AWS-9, secrets
# applicatifs statiques sans rotation automatique). La variable expose
# l'intention sans créer de ressource ni de secret.
#
# Quand enable_secrets_manager_rotation=true, ajouter en tâche dédiée :
# - aws_secretsmanager_secret_rotation par secret éligible
# - Lambda de rotation en VPC (ou rotation managée RDS/DocumentDB native)
# - permissions lambda:InvokeFunction / secretsmanager sur le secret ciblé
resource "terraform_data" "secrets_manager_rotation" {
  count = var.enable_secrets_manager_rotation ? 1 : 0

  input = {
    enabled = var.enable_secrets_manager_rotation
    note    = "Rotation placeholder enabled; attach per-secret rotation resources in a dedicated follow-up (AWS-8/AWS-9 for DB credentials)."
  }
}
