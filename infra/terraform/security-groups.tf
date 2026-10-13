# Règle de sécurité : les bases de données (RDS, DocumentDB, Redis) ne sont
# joignables QUE depuis les security groups EKS (contrôleur + noeuds), jamais
# depuis 0.0.0.0/0.
#
# Les règles croisées (cluster <-> noeuds) sont déclarées via
# `aws_security_group_rule` pour éviter les dépendances circulaires.

# --- EKS : plan de contrôle -------------------------------------------------

resource "aws_security_group" "eks_cluster" {
  name        = "${local.name}-eks-cluster"
  description = "Security group du plan de contrôle EKS"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(local.tags, { Name = "${local.name}-eks-cluster" })
}

resource "aws_security_group_rule" "eks_cluster_ingress_https_nodes" {
  security_group_id        = aws_security_group.eks_cluster.id
  type                     = "ingress"
  from_port                = 443
  to_port                  = 443
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_nodes.id
  description              = "HTTPS from EKS nodes"
}

resource "aws_security_group_rule" "eks_cluster_ingress_https_vpc" {
  security_group_id = aws_security_group.eks_cluster.id
  type              = "ingress"
  from_port         = 443
  to_port           = 443
  protocol          = "tcp"
  cidr_blocks       = [var.vpc_cidr]
  description       = "HTTPS from VPC (private endpoint, bastion)"
}

resource "aws_security_group_rule" "eks_cluster_ingress_https_self" {
  security_group_id = aws_security_group.eks_cluster.id
  type              = "ingress"
  from_port         = 443
  to_port           = 443
  protocol          = "tcp"
  self              = true
  description       = "Control plane internal traffic"
}

# --- EKS : noeuds -----------------------------------------------------------

resource "aws_security_group" "eks_nodes" {
  name        = "${local.name}-eks-nodes"
  description = "Security group des noeuds EKS"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(local.tags, { Name = "${local.name}-eks-nodes" })
}

resource "aws_security_group_rule" "eks_nodes_ingress_kubelet" {
  security_group_id        = aws_security_group.eks_nodes.id
  type                     = "ingress"
  from_port                = 10250
  to_port                  = 10250
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_cluster.id
  description              = "Kubelet from control plane"
}

resource "aws_security_group_rule" "eks_nodes_ingress_nodeport" {
  security_group_id        = aws_security_group.eks_nodes.id
  type                     = "ingress"
  from_port                = 30000
  to_port                  = 32767
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_cluster.id
  description              = "NodePort from control plane"
}

resource "aws_security_group_rule" "eks_nodes_ingress_self" {
  security_group_id = aws_security_group.eks_nodes.id
  type              = "ingress"
  from_port         = 1025
  to_port           = 65535
  protocol          = "tcp"
  self              = true
  description       = "Node to node traffic"
}

# --- Bastion (optionnel) ----------------------------------------------------

resource "aws_security_group" "bastion" {
  name        = "${local.name}-bastion"
  description = "Security group du bastion (optionnel)"
  vpc_id      = aws_vpc.main.id

  dynamic "ingress" {
    for_each = var.bastion_allowed_cidrs
    content {
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = [ingress.value]
      description = "SSH"
    }
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(local.tags, { Name = "${local.name}-bastion" })
}

# --- RDS PostgreSQL ---------------------------------------------------------

resource "aws_security_group" "rds" {
  name        = "${local.name}-rds"
  description = "Security group de l'instance RDS PostgreSQL"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(local.tags, { Name = "${local.name}-rds" })
}

resource "aws_security_group_rule" "rds_ingress_nodes" {
  security_group_id        = aws_security_group.rds.id
  type                     = "ingress"
  from_port                = 5432
  to_port                  = 5432
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_nodes.id
  description              = "PostgreSQL from EKS nodes"
}

resource "aws_security_group_rule" "rds_ingress_cluster" {
  security_group_id        = aws_security_group.rds.id
  type                     = "ingress"
  from_port                = 5432
  to_port                  = 5432
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_cluster.id
  description              = "PostgreSQL from EKS control plane"
}

# --- DocumentDB -------------------------------------------------------------

resource "aws_security_group" "docdb" {
  name        = "${local.name}-docdb"
  description = "Security group du cluster DocumentDB"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(local.tags, { Name = "${local.name}-docdb" })
}

resource "aws_security_group_rule" "docdb_ingress_nodes" {
  security_group_id        = aws_security_group.docdb.id
  type                     = "ingress"
  from_port                = 27017
  to_port                  = 27017
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_nodes.id
  description              = "MongoDB from EKS nodes"
}

resource "aws_security_group_rule" "docdb_ingress_cluster" {
  security_group_id        = aws_security_group.docdb.id
  type                     = "ingress"
  from_port                = 27017
  to_port                  = 27017
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_cluster.id
  description              = "MongoDB from EKS control plane"
}

# --- ElastiCache Redis ------------------------------------------------------

resource "aws_security_group" "redis" {
  name        = "${local.name}-redis"
  description = "Security group du cluster ElastiCache Redis"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(local.tags, { Name = "${local.name}-redis" })
}

resource "aws_security_group_rule" "redis_ingress_nodes" {
  security_group_id        = aws_security_group.redis.id
  type                     = "ingress"
  from_port                = 6379
  to_port                  = 6379
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_nodes.id
  description              = "Redis from EKS nodes"
}

resource "aws_security_group_rule" "redis_ingress_cluster" {
  security_group_id        = aws_security_group.redis.id
  type                     = "ingress"
  from_port                = 6379
  to_port                  = 6379
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_cluster.id
  description              = "Redis from EKS control plane"
}

# OpenSearch Security Group
resource "aws_security_group" "opensearch" {
  name        = "${local.name}-opensearch"
  vpc_id      = aws_vpc.main.id
  description = "Security group for OpenSearch domain"

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(local.tags, {
    Name = "${local.name}-opensearch"
  })
}

resource "aws_security_group_rule" "opensearch_ingress_https_from_eks_nodes" {
  security_group_id        = aws_security_group.opensearch.id
  type                     = "ingress"
  from_port                = 443
  to_port                  = 443
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_nodes.id
  description              = "HTTPS access from EKS worker nodes"
}

resource "aws_security_group_rule" "opensearch_ingress_https_from_eks_cluster" {
  security_group_id        = aws_security_group.opensearch.id
  type                     = "ingress"
  from_port                = 443
  to_port                  = 443
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.eks_cluster.id
  description              = "HTTPS access from EKS control plane"
}
