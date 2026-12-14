# SES v2 — email transactionnel.
#
# La sortie du sandbox SES (production access) est une opération MANUELLE dans
# la console AWS : elle n'est pas automatisable via Terraform et doit être
# demandée avant d'envoyer vers des adresses arbitraires. L'émulateur/les tests
# ne prouvent pas la délivrabilité réelle (DKIM/SPF/DMARC + réputation).
#
# DNS à publier sur le domaine (non gérés ici : ce stack ne possède pas de
# hosted zone Route53) :
#   - DKIM : 3 CNAME "<token>._domainkey.<ses_domain>" fournis par l'output
#     `ses_dkim_tokens`
#   - SPF   : TXT "<ses_domain>" -> "v=spf1 include:amazonses.com ~all"
#   - DMARC : TXT "_dmarc.<ses_domain>" -> "v=DMARC1; p=quarantine; rua=mailto:dmarc@<ses_domain>"

locals {
  ses_domain_identity_enabled = (
    var.ses_create_domain_identity && trimspace(var.ses_domain) != ""
  )
  ses_address_identity_enabled = (
    !var.ses_create_domain_identity && trimspace(var.ses_from_address) != ""
  )
  ses_configuration_set_name = (
    trimspace(var.ses_configuration_set_name) != ""
    ? var.ses_configuration_set_name
    : local.name
  )
  ses_identity_arns = compact([
    try(aws_sesv2_email_identity.domain[0].arn, ""),
    try(aws_sesv2_email_identity.address[0].arn, ""),
  ])
}

# Évite une configuration silencieusement inutilisable (politique sans identité).
resource "terraform_data" "ses_identity_guard" {
  lifecycle {
    precondition {
      condition = (
        local.ses_domain_identity_enabled || local.ses_address_identity_enabled
      )
      error_message = "Configurez ses_domain (identité domaine) ou ses_from_address avec ses_create_domain_identity=false (identité adresse)."
    }
  }
}

# Easy DKIM est activé par défaut pour une identité de domaine.
resource "aws_sesv2_email_identity" "domain" {
  count = local.ses_domain_identity_enabled ? 1 : 0

  email_identity = var.ses_domain

  dkim_signing_attributes {
    next_signing_key_length = "RSA_2048_BIT"
  }

  tags = local.tags
}

# Fallback sans domaine : identité d'adresse unique (vérification par email).
resource "aws_sesv2_email_identity" "address" {
  count = local.ses_address_identity_enabled ? 1 : 0

  email_identity = var.ses_from_address

  tags = local.tags
}

resource "aws_sesv2_configuration_set" "main" {
  configuration_set_name = local.ses_configuration_set_name

  delivery_options {
    # Impose TLS pour la remise des messages.
    tls_policy = "REQUIRE"
  }

  reputation_options {
    reputation_metrics_enabled = true
  }

  sending_options {
    sending_enabled = true
  }

  suppression_options {
    suppressed_reasons = ["BOUNCE", "COMPLAINT"]
  }

  tags = local.tags
}

# Destination CloudWatch pour les bounces et plaintes du configuration set.
# CloudWatch évite un topic SNS + politique de topic supplémentaires ; les
# métriques sont publiées sous le namespace AWS/SES.
resource "aws_sesv2_configuration_set_event_destination" "bounces_complaints" {
  configuration_set_name = aws_sesv2_configuration_set.main.configuration_set_name
  event_destination_name = "${local.name}-bounces-complaints"

  event_destination {
    enabled              = true
    matching_event_types = ["BOUNCE", "COMPLAINT"]

    cloud_watch_destination {
      dimension_configuration {
        dimension_name         = "ses:configuration-set"
        dimension_value_source = "MESSAGE_TAG"
      }
    }
  }
}

# Suppression list au niveau du compte (singleton par compte/région).
resource "aws_sesv2_account_suppression_attributes" "main" {
  suppressed_reasons = ["BOUNCE", "COMPLAINT"]
}

# Politique IAM least-privilege portée par les identités + le configuration set.
# Aucune ressource "*" : elle sera attachée à un rôle IRSA en AWS-7.
data "aws_iam_policy_document" "ses_send" {
  statement {
    sid    = "SesSend"
    effect = "Allow"

    actions = [
      "ses:SendEmail",
    ]

    resources = compact(concat(
      local.ses_identity_arns,
      [aws_sesv2_configuration_set.main.arn],
    ))
  }
}

resource "aws_iam_policy" "ses_send" {
  name        = "${local.name}-ses-send"
  description = "Least-privilege SES send permissions for ${local.name}"
  policy      = data.aws_iam_policy_document.ses_send.json

  tags = local.tags
}
