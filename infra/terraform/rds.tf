# Instance RDS PostgreSQL 16, privée (sous-réseaux privés uniquement).
# Les mots de passe sont générés par `random_password` : ils ne sont JAMAIS committés.
# Les valeurs sont stockées dans le state (chiffré S3) puis propagées vers
# AWS Secrets Manager / les charts Helm (références CSI, jamais de valeur en clair).

resource "random_password" "postgres" {
  length           = 24
  special          = true
  override_special = "!*()-_"
  min_lower        = 1
  min_upper        = 1
  min_numeric      = 1
  min_special      = 1

  keepers = {
    rotation = var.environment
  }
}

resource "aws_db_subnet_group" "private" {
  name       = "${local.name}-db-subnet"
  subnet_ids = aws_subnet.private[*].id

  tags = local.tags
}

# Parameter group PostgreSQL 16 : force SSL côté RDS (défense en profondeur
# avec `sslmode` côté client). Les changements statiques s'appliquent au reboot
# / prochaine fenêtre de maintenance sauf apply_immediately.
resource "aws_db_parameter_group" "postgres" {
  name_prefix = "${local.name}-pg16-"
  family      = var.rds_parameter_group_family
  description = "PostgreSQL 16 hardening for ${local.name}"

  parameter {
    name         = "rds.force_ssl"
    value        = "1"
    apply_method = "pending-reboot"
  }

  # Logging raisonnable pour audit/diagnostic (sans fuite de données applicatives).
  parameter {
    name         = "log_min_duration_statement"
    value        = "1000"
    apply_method = "immediate"
  }

  parameter {
    name         = "log_connections"
    value        = "1"
    apply_method = "immediate"
  }

  parameter {
    name         = "log_disconnections"
    value        = "1"
    apply_method = "immediate"
  }

  lifecycle {
    create_before_destroy = true
  }

  tags = local.tags
}

resource "aws_db_instance" "postgres" {
  identifier     = "${local.name}-postgres"
  engine         = "postgres"
  engine_version = var.rds_engine_version
  instance_class = var.rds_instance_class

  allocated_storage = var.rds_allocated_storage
  storage_type      = "gp3"
  storage_encrypted = true

  db_name  = var.db_name
  username = var.db_username
  password = random_password.postgres.result
  port     = 5432

  # HA / sécurité production.
  multi_az            = var.rds_multi_az
  deletion_protection = var.rds_deletion_protection
  apply_immediately   = var.rds_apply_immediately

  # Backups / PITR (rétention >= 7 jours recommandée).
  backup_retention_period = var.rds_backup_retention_period
  backup_window           = var.rds_backup_window
  maintenance_window      = var.rds_maintenance_window
  copy_tags_to_snapshot   = true

  # Snapshot final déterministe quand skip_final_snapshot=false.
  skip_final_snapshot       = var.rds_skip_final_snapshot
  final_snapshot_identifier = var.rds_skip_final_snapshot ? null : "${local.name}-postgres-final"

  auto_minor_version_upgrade = true
  publicly_accessible        = false

  db_subnet_group_name   = aws_db_subnet_group.private.name
  vpc_security_group_ids = [aws_security_group.rds.id]
  parameter_group_name   = aws_db_parameter_group.postgres.name

  # CA TLS RDS (le client doit valider la chaîne ; voir POSTGRES_SSL_CA_PATH).
  ca_cert_identifier = var.rds_ca_cert_identifier

  tags = local.tags
}

# ---------------------------------------------------------------------------
# Rôle PostgreSQL READ-ONLY pour le service search (search_reader).
#
# DÉCISION FERME (AWS-8) : provisionné par Terraform avec le rôle master RDS
# (rds_superuser) car la migration applicative 1700000000007 ne peut pas
# CREATE ROLE sur RDS (rôle de migration non-CREATEROLE). La migration 7 reste
# pour local/dev et est SKIPPÉE explicitement en production/staging.
#
# Le provider postgresql se connecte à la DB (réseau privé/VPC) pendant
# plan/apply : exécuter Terraform depuis un runner ayant accès réseau à RDS
# (CI dans le VPC, bastion, ou équivalent). Le mot de passe n'est jamais en
# output Terraform ; il est stocké dans Secrets Manager.
# ---------------------------------------------------------------------------

resource "random_password" "search_reader" {
  length           = 24
  special          = true
  override_special = "!*()-_"
  min_lower        = 1
  min_upper        = 1
  min_numeric      = 1
  min_special      = 1

  keepers = {
    rotation = var.environment
  }
}

resource "aws_secretsmanager_secret" "search_reader" {
  name                    = "${local.name}/search-reader"
  description             = "Read-only PostgreSQL credentials for the search service (${local.name})."
  recovery_window_in_days = var.search_reader_secret_recovery_window_days

  tags = merge(local.tags, {
    Name      = "${local.name}/search-reader"
    Component = "search"
  })
}

resource "aws_secretsmanager_secret_version" "search_reader" {
  secret_id = aws_secretsmanager_secret.search_reader.id

  secret_string = jsonencode({
    engine   = "postgres"
    host     = aws_db_instance.postgres.address
    port     = aws_db_instance.postgres.port
    dbname   = aws_db_instance.postgres.db_name
    username = var.search_reader_username
    password = random_password.search_reader.result
    # Aide à la consommation côté app/config (nom d'env attendu).
    env = {
      POSTGRES_RO_HOST     = aws_db_instance.postgres.address
      POSTGRES_RO_PORT     = tostring(aws_db_instance.postgres.port)
      POSTGRES_RO_DB       = aws_db_instance.postgres.db_name
      POSTGRES_RO_USER     = var.search_reader_username
      POSTGRES_RO_PASSWORD = random_password.search_reader.result
    }
  })
}

# Rôle login read-only (idempotent). Pas de privilège de création/admin.
# Gated par manage_search_reader_role pour permettre un bootstrap en 2 temps
# (voir commentaire provider postgresql dans main.tf).
resource "postgresql_role" "search_reader" {
  count    = var.manage_search_reader_role ? 1 : 0
  name     = var.search_reader_username
  login    = true
  password = random_password.search_reader.result

  superuser                 = false
  create_database           = false
  create_role               = false
  replication               = false
  bypass_row_level_security = false

  depends_on = [aws_db_instance.postgres]
}

resource "postgresql_grant" "search_reader_database_connect" {
  count       = var.manage_search_reader_role ? 1 : 0
  database    = aws_db_instance.postgres.db_name
  role        = postgresql_role.search_reader[0].name
  object_type = "database"
  privileges  = ["CONNECT"]

  depends_on = [postgresql_role.search_reader]
}

resource "postgresql_grant" "search_reader_schema_usage" {
  count       = var.manage_search_reader_role ? 1 : 0
  database    = aws_db_instance.postgres.db_name
  role        = postgresql_role.search_reader[0].name
  schema      = "public"
  object_type = "schema"
  privileges  = ["USAGE"]

  depends_on = [postgresql_role.search_reader]
}

resource "postgresql_grant" "search_reader_tables_select" {
  count       = var.manage_search_reader_role ? 1 : 0
  database    = aws_db_instance.postgres.db_name
  role        = postgresql_role.search_reader[0].name
  schema      = "public"
  object_type = "table"
  privileges  = ["SELECT"]

  depends_on = [postgresql_role.search_reader]
}

# Tables futures créées par le rôle master (propriétaire du schéma/app migrations).
resource "postgresql_default_privileges" "search_reader_tables_select" {
  count    = var.manage_search_reader_role ? 1 : 0
  database = aws_db_instance.postgres.db_name
  role     = postgresql_role.search_reader[0].name
  schema   = "public"
  owner    = var.db_username

  object_type = "table"
  privileges  = ["SELECT"]

  depends_on = [postgresql_role.search_reader]
}
