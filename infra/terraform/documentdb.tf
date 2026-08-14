# Cluster DocumentDB (moteur mongodb) privé + une instance.
# Mot de passe généré par `random_password` (alphanumérique pour rester
# compatible avec les URI de connexion MongoDB et les règles AWS).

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

resource "aws_docdb_cluster" "mongo" {
  cluster_identifier      = "${local.name}-docdb"
  engine                  = "docdb"
  engine_version          = var.docdb_engine_version
  master_username         = var.db_username
  master_password         = random_password.docdb.result
  port                    = 27017
  db_subnet_group_name    = aws_docdb_subnet_group.private.name
  vpc_security_group_ids  = [aws_security_group.docdb.id]
  skip_final_snapshot     = true
  backup_retention_period = 7
  preferred_backup_window = "04:00-05:00"
  storage_encrypted       = true

  tags = local.tags
}

resource "aws_docdb_cluster_instance" "mongo" {
  count                      = 1
  identifier                 = "${local.name}-docdb-0"
  cluster_identifier         = aws_docdb_cluster.mongo.id
  instance_class             = var.docdb_instance_class
  auto_minor_version_upgrade = true

  tags = local.tags
}
