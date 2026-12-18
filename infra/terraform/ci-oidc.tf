# GitLab CI OIDC — AWS-13.
#
# Provider/trust POLICY DISTINCTS du provider OIDC EKS (eks.tf) utilisé par
# IRSA. Ce rôle est assumé par les jobs GitLab via `id_tokens` + STS
# AssumeRoleWithWebIdentity : aucune clé AWS statique dans la CI.
#
# Ressources gated par `enable_gitlab_ci_oidc` (défaut false). Activer seulement
# quand le projet GitLab, les refs autorisées et AWS_ROLE_ARN sont configurés.

data "tls_certificate" "gitlab_ci" {
  count = var.enable_gitlab_ci_oidc ? 1 : 0
  url   = var.gitlab_oidc_url
}

resource "aws_iam_openid_connect_provider" "gitlab_ci" {
  count = var.enable_gitlab_ci_oidc ? 1 : 0

  url             = var.gitlab_oidc_url
  client_id_list  = [var.gitlab_oidc_audience]
  thumbprint_list = [data.tls_certificate.gitlab_ci[0].certificates[0].sha1_fingerprint]

  tags = merge(local.tags, { Component = "ci" })
}

locals {
  gitlab_oidc_host = replace(var.gitlab_oidc_url, "https://", "")
  # GitLab OIDC `sub` (protégé/kt) :
  #   project_path:<namespace>/<project>:ref_type:branch:ref:<branch>
  gitlab_ci_allowed_subjects = length(var.gitlab_ci_allowed_subjects) > 0 ? var.gitlab_ci_allowed_subjects : [
    for ref in var.gitlab_ci_allowed_refs :
    "project_path:${var.gitlab_ci_project_path}:ref_type:branch:ref:${ref}"
  ]
}

data "aws_iam_policy_document" "gitlab_ci_assume_role" {
  count = var.enable_gitlab_ci_oidc ? 1 : 0

  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.gitlab_ci[0].arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.gitlab_oidc_host}:aud"
      values   = [var.gitlab_oidc_audience]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.gitlab_oidc_host}:sub"
      values   = local.gitlab_ci_allowed_subjects
    }
  }
}

resource "aws_iam_role" "gitlab_ci" {
  count = var.enable_gitlab_ci_oidc ? 1 : 0

  name                 = "${local.name}-gitlab-ci"
  description          = "GitLab CI role (OIDC) for ${local.name}: ECR push + optional Terraform plan."
  assume_role_policy   = data.aws_iam_policy_document.gitlab_ci_assume_role[0].json
  max_session_duration = var.gitlab_ci_max_session_duration

  lifecycle {
    precondition {
      condition     = length(local.gitlab_ci_allowed_subjects) > 0
      error_message = "GitLab CI OIDC: configure gitlab_ci_project_path (+ gitlab_ci_allowed_refs) ou gitlab_ci_allowed_subjects explicites."
    }
    precondition {
      condition     = alltrue([for s in local.gitlab_ci_allowed_subjects : can(regex("^project_path:[^:]+/.+:ref_type:(branch|tag):ref:.+$", s))])
      error_message = "GitLab CI OIDC: chaque subject doit respecter project_path:<namespace/projet>:ref_type:branch|tag:ref:<nom>."
    }
  }

  tags = merge(local.tags, { Component = "ci" })
}

# Least-privilege ECR : auth token (compte) + push uniquement sur les 3
# repositories du projet. Aucun accès administrateur, aucun secret statique.
data "aws_iam_policy_document" "gitlab_ci_ecr" {
  count = var.enable_gitlab_ci_oidc ? 1 : 0

  statement {
    sid    = "EcrAuthToken"
    effect = "Allow"
    actions = [
      "ecr:GetAuthorizationToken",
    ]

    resources = ["*"]
  }

  statement {
    sid    = "EcrPush"
    effect = "Allow"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:GetDownloadUrlForLayer",
      "ecr:BatchGetImage",
      "ecr:InitiateLayerUpload",
      "ecr:UploadLayerPart",
      "ecr:CompleteLayerUpload",
      "ecr:PutImage",
    ]

    resources = [
      aws_ecr_repository.api.arn,
      aws_ecr_repository.web.arn,
      aws_ecr_repository.search.arn,
    ]
  }
}

resource "aws_iam_policy" "gitlab_ci_ecr" {
  count = var.enable_gitlab_ci_oidc ? 1 : 0

  name        = "${local.name}-gitlab-ci-ecr"
  description = "Least-privilege ECR push for GitLab CI (${local.name})."
  policy      = data.aws_iam_policy_document.gitlab_ci_ecr[0].json

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "gitlab_ci_ecr" {
  count = var.enable_gitlab_ci_oidc ? 1 : 0

  role       = aws_iam_role.gitlab_ci[0].name
  policy_arn = aws_iam_policy.gitlab_ci_ecr[0].arn
}

# Plan Terraform (optionnel) : lecture du state, lecture seule des ressources.
# Désactivé par défaut (`enable_gitlab_ci_terraform_plan=false`) ; à n'activer
# que si le job CI `terraform:plan` est utilisé avec un backend dédié.
data "aws_iam_policy_document" "gitlab_ci_terraform_plan" {
  count = var.enable_gitlab_ci_oidc && var.enable_gitlab_ci_terraform_plan ? 1 : 0

  statement {
    sid    = "TerraformStateRead"
    effect = "Allow"
    actions = [
      "s3:GetObject",
      "s3:ListBucket",
    ]

    resources = [
      aws_s3_bucket.tfstate.arn,
      "${aws_s3_bucket.tfstate.arn}/*",
    ]
  }

  statement {
    sid    = "TerraformLockRead"
    effect = "Allow"
    actions = [
      "dynamodb:DescribeTable",
      "dynamodb:GetItem",
    ]

    resources = [aws_dynamodb_table.tfstate_lock.arn]
  }

  statement {
    sid    = "TerraformPlanReadOnly"
    effect = "Allow"
    actions = [
      "ec2:Describe*",
      "iam:Get*",
      "iam:List*",
      "rds:Describe*",
      "rds:ListTagsForResource",
      "docdb:Describe*",
      "docdb:ListTagsForResource",
      "elasticache:Describe*",
      "elasticache:ListTagsForResource",
      "s3:GetBucket*",
      "s3:GetObject*",
      "s3:List*",
      "es:Describe*",
      "es:ListTagsForResource",
      "cloudwatch:Describe*",
      "cloudwatch:Get*",
      "cloudwatch:List*",
      "logs:Describe*",
      "logs:Get*",
      "logs:List*",
      "sns:Get*",
      "sns:List*",
      "secretsmanager:DescribeSecret",
      "secretsmanager:ListSecrets",
      "sts:GetCallerIdentity",
    ]

    resources = ["*"]
  }
}

resource "aws_iam_policy" "gitlab_ci_terraform_plan" {
  count = var.enable_gitlab_ci_oidc && var.enable_gitlab_ci_terraform_plan ? 1 : 0

  name        = "${local.name}-gitlab-ci-terraform-plan"
  description = "Read-only permissions for GitLab CI terraform plan (${local.name})."
  policy      = data.aws_iam_policy_document.gitlab_ci_terraform_plan[0].json

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "gitlab_ci_terraform_plan" {
  count = var.enable_gitlab_ci_oidc && var.enable_gitlab_ci_terraform_plan ? 1 : 0

  role       = aws_iam_role.gitlab_ci[0].name
  policy_arn = aws_iam_policy.gitlab_ci_terraform_plan[0].arn
}
