provider "aws" {
  region = var.region

  default_tags {
    tags = local.tags
  }
}

locals {
  name = "${var.project_name}-${var.environment}"
  tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Provider PostgreSQL (cyrilgdn/postgresql) utilisé UNIQUEMENT pour provisionner
# le rôle read-only `search_reader` sur RDS (AWS-8). Il se connecte avec le
# master RDS (rds_superuser) : exécuter `terraform plan/apply` depuis un runner
# ayant un accès réseau privé à RDS (VPC/CI/bastion), sinon la connexion échoue.
#
# SSL : `rds.force_ssl=1` est imposé côté serveur. Le provider utilise
# `sslmode=require` (transport chiffré). La validation du certificat
# serveur/hostname dépend du CA présent sur le runner (`verify-full` peut être
# utilisé quand le bundle CA RDS est installé sur le runner).
#
# BOOTSTRAP (important) : la config du provider dépend des attributs RDS. Lors
# de la création initiale, faire un apply en 2 temps :
#   1) terraform apply -target=random_password.postgres -target=random_password.search_reader -target=aws_db_subnet_group.private -target=aws_db_parameter_group.postgres -target=aws_db_instance.postgres -target=aws_secretsmanager_secret.search_reader -target=aws_secretsmanager_secret_version.search_reader
#   2) terraform apply   (crée le rôle/grants search_reader)
# Alternativement, poser `manage_search_reader_role=false` au 1er apply puis
# `true` au 2e apply (voir variables.tf / rds.tf).
# Aucun secret n'est exposé en output.
provider "postgresql" {
  host            = aws_db_instance.postgres.address
  port            = aws_db_instance.postgres.port
  database        = aws_db_instance.postgres.db_name
  username        = aws_db_instance.postgres.username
  password        = random_password.postgres.result
  sslmode         = "require"
  superuser       = false
  connect_timeout = 15
}
