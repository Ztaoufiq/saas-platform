# Backend de state distant : S3 + verrouillage DynamoDB.
#
# Les valeurs ci-dessous sont des valeurs PAR DÉFAUT. Aucun secret ici.
# Pour initialiser avec les vraies valeurs (sans les commiter) :
#
#   terraform init \
#     -backend-config="bucket=mon-bucket-tfstate" \
#     -backend-config="region=eu-west-1" \
#     -backend-config="dynamodb_table=saas-tfstate-lock"
#
# Le bucket et la table doivent exister (créés par ce même dépôt : `s3.tf`,
# ou manuellement pour le tout premier apply).
terraform {
  backend "s3" {
    bucket         = "saas-monorepo-tfstate"
    key            = "infra/terraform/terraform.tfstate"
    region         = "eu-west-1"
    dynamodb_table = "saas-tfstate-lock"
    encrypt        = true
  }
}
