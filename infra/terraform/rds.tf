# Instance RDS PostgreSQL 16, privée (sous-réseaux privés uniquement).
# Le mot de passe est généré par `random_password` : il n'est JAMAIS commité.
# La valeur est stockée dans le state (chiffré S3) puis propagée vers
# AWS Secrets Manager / les charts Helm.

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

resource "aws_db_instance" "postgres" {
  identifier              = "${local.name}-postgres"
  engine                  = "postgres"
  engine_version          = var.rds_engine_version
  instance_class          = var.rds_instance_class
  allocated_storage       = 20
  storage_type            = "gp3"
  storage_encrypted       = true
  db_name                 = var.db_name
  username                = var.db_username
  password                = random_password.postgres.result
  port                    = 5432
  multi_az                = false
  db_subnet_group_name    = aws_db_subnet_group.private.name
  vpc_security_group_ids  = [aws_security_group.rds.id]
  skip_final_snapshot     = true
  backup_retention_period = 7
  backup_window           = "03:00-04:00"
  maintenance_window      = "sun:04:00-sun:05:00"
  publicly_accessible     = false

  tags = local.tags
}
