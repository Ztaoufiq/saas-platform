# Cluster DocumentDB (moteur mongodb) privé, Multi-AZ (>=2 instances) et durci.
#
# Sécurité / exploitation (prod) :
# - >= 2 instances (writer + reader) pour la HA Multi-AZ.
# - Deletion protection + snapshot final déterministe (configurable).
# - PITR : rétention des backups >= 7 jours (paramétrable).
# - TLS activé explicitement via parameter group (défense en profondeur ;
#   DocumentDB impose TLS côté cluster).
# - Accès réseau privé uniquement (subnets privés + SG EKS-only, voir
#   security-groups.tf). storage_encrypted = true.
#
# Credentials : mot de passe généré par `random_password` (alphanumérique pour
# rester compatible avec les URI de connexion MongoDB / règles AWS), stocké
# dans le state (S3 chiffré) et dans AWS Secrets Manager (jamais en output).

resource "random_password" "docdb" {
  length      = 32
  special     = false
  min_lower   = 1
  min_upper   = 1
  min_numeric = 1

  keepers = {
    rotation = var.environment
  }
}

resource "aws_docdb_subnet_group" "private" {
  name       = "${local.name}-docdb-subnet"
  subnet_ids = aws_subnet.private[*].id

  tags = local.tags
}

# Parameter group DocumentDB : TLS explicite (défense en profondeur).
resource "aws_docdb_cluster_parameter_group" "mongo" {
  name_prefix = "${local.name}-docdb5-"
  family      = var.docdb_parameter_group_family
  description = "DocumentDB hardening for ${local.name}"

  parameter {
    name  = "tls"
    value = "enabled"
  }

  tags = local.tags
}

resource "aws_docdb_cluster" "mongo" {
  cluster_identifier = "${local.name}-docdb"
  engine             = "docdb"
  engine_version     = var.docdb_engine_version

  master_username = var.db_username
  master_password = random_password.docdb.result
  port            = 27017

  db_subnet_group_name   = aws_docdb_subnet_group.private.name
  vpc_security_group_ids = [aws_security_group.docdb.id]

  # HA / sécurité production.
  deletion_protection = var.docdb_deletion_protection
  apply_immediately   = var.docdb_apply_immediately

  # Backups / PITR (rétention >= 7 jours recommandée).
  backup_retention_period      = var.docdb_backup_retention_period
  preferred_backup_window      = var.docdb_backup_window
  preferred_maintenance_window = var.docdb_maintenance_window
  copy_tags_to_snapshot        = true

  # Snapshot final déterministe quand skip_final_snapshot=false.
  skip_final_snapshot       = var.docdb_skip_final_snapshot
  final_snapshot_identifier = var.docdb_skip_final_snapshot ? null : "${local.name}-docdb-final"

  db_cluster_parameter_group_name = aws_docdb_cluster_parameter_group.mongo.name
  storage_encrypted               = true

  tags = local.tags
}

# >= 2 instances (writer + reader) réparties sur les sous-réseaux privés
# (Multi-AZ). Le count est paramétrable (default 2).
resource "aws_docdb_cluster_instance" "mongo" {
  count = var.docdb_instance_count

  identifier         = "${local.name}-docdb-${count.index}"
  cluster_identifier = aws_docdb_cluster.mongo.id
  instance_class     = var.docdb_instance_class

  auto_minor_version_upgrade = true
  apply_immediately          = var.docdb_apply_immediately

  tags = local.tags
}

# ---------------------------------------------------------------------------
# Credentials DocumentDB dans AWS Secrets Manager (jamais en output Terraform).
# Contient les composants de connexion + une URI prête à l'emploi (MONGO_URI)
# ET les variables d'env consommées par l'API/search (DocumentDB : TLS + CA
# bundle requis, retryWrites=false, replicaSet=rs0). Le CA bundle Amazon (rds-
# combined-ca-bundle / global-bundle) doit être monté en fichier par la
# plateforme (Helm/CSI) et référencé par MONGO_TLS_CA_PATH.
# ---------------------------------------------------------------------------

resource "aws_secretsmanager_secret" "docdb" {
  name                    = "${local.name}/docdb"
  description             = "DocumentDB credentials for ${local.name} (Mongo-compatible)."
  recovery_window_in_days = var.docdb_secret_recovery_window_days

  tags = merge(local.tags, {
    Name      = "${local.name}/docdb"
    Component = "docdb"
  })
}

resource "aws_secretsmanager_secret_version" "docdb" {
  secret_id = aws_secretsmanager_secret.docdb.id

  secret_string = jsonencode({
    engine   = "docdb"
    host     = aws_docdb_cluster.mongo.endpoint
    port     = aws_docdb_cluster.mongo.port
    dbname   = var.db_name
    username = var.db_username
    password = random_password.docdb.result
    # URI MongoDB-compatible (le CA/tls est fourni côté client via options/env).
    uri = "mongodb://${var.db_username}:${random_password.docdb.result}@${aws_docdb_cluster.mongo.endpoint}:${aws_docdb_cluster.mongo.port}/${var.db_name}?replicaSet=rs0&readPreference=secondaryPreferred&retryWrites=false"
    # Variables d'env prêtes à injecter (SecretProviderClass / envFrom).
    env = {
      MONGO_URI                 = "mongodb://${var.db_username}:${random_password.docdb.result}@${aws_docdb_cluster.mongo.endpoint}:${aws_docdb_cluster.mongo.port}/${var.db_name}?replicaSet=rs0&readPreference=secondaryPreferred&retryWrites=false"
      MONGO_TLS                 = "true"
      MONGO_TLS_REJECT_UNAUTHORIZED = "true"
      MONGO_RETRY_WRITES        = "false"
      MONGO_REPLICA_SET         = "rs0"
      MONGO_READ_PREFERENCE     = "secondaryPreferred"
      # MONGO_TLS_CA_PATH : À SURCHARGER OBLIGATOIREMENT côté déploiement (Helm/CSI)
      # avec le chemin du CA bundle DocumentDB/RDS monté en fichier, ex:
      # /etc/ssl/certs/global-bundle.pem (Amazon DocumentDB) ou le bundle RDS.
      # Volontairement absent du secret pour ne pas injecter une valeur vide :
      # sans CA explicite, la validation TLS dépend du trust store de l'image.
    }
  })
}
