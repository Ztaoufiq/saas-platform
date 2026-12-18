#!/usr/bin/env bash
# Configuration AWS pour l'émulateur local (projet explicite, source-able).
#
# Usage :
#   source scripts/aws-emulator-env.sh
#
# Ce script n'est PAS un script officiel `emulatorctl env`. Il positionne les
# variables attendues par la plateforme (API + search) pour pointer vers
# l'émulateur AWS local (aws-emulator) en HTTPS (CA auto-signée).
#
# IMPORTANT : ne pas utiliser en production/staging (le bootstrap refuse
# AWS_USE_EMULATOR / AWS_ENDPOINT_URL dans ces environnements).

AWS_EMULATOR_DIR="${AWS_EMULATOR_DIR:-$HOME/.aws/emulator/9297}"

export AWS_USE_EMULATOR="true"
export AWS_ENDPOINT_URL="${AWS_ENDPOINT_URL:-https://127.0.0.1:9297}"
export AWS_REGION="${AWS_REGION:-eu-west-1}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-$AWS_REGION}"

# Defaults dev/test non sensibles (aucun secret). Peuvent être surchargés avant
# le `source` ou via l'environnement.
export AWS_S3_BUCKET="${AWS_S3_BUCKET:-saas-assets-local}"
export AWS_S3_FORCE_PATH_STYLE="${AWS_S3_FORCE_PATH_STYLE:-true}"
export SES_FROM="${SES_FROM:-noreply@example.test}"
export AWS_SES_FROM_ADDRESS="${AWS_SES_FROM_ADDRESS:-$SES_FROM}"

if [ -f "$AWS_EMULATOR_DIR/emulator_credentials" ]; then
  export AWS_SHARED_CREDENTIALS_FILE="$AWS_EMULATOR_DIR/emulator_credentials"
elif [ -f "$AWS_EMULATOR_DIR/credentials" ]; then
  export AWS_SHARED_CREDENTIALS_FILE="$AWS_EMULATOR_DIR/credentials"
else
  unset AWS_SHARED_CREDENTIALS_FILE
fi

if [ -f "$AWS_EMULATOR_DIR/config" ]; then
  export AWS_CONFIG_FILE="$AWS_EMULATOR_DIR/config"
else
  unset AWS_CONFIG_FILE
fi

if [ -f "$AWS_EMULATOR_DIR/ca.pem" ]; then
  export AWS_CA_BUNDLE="${AWS_CA_BUNDLE:-$AWS_EMULATOR_DIR/ca.pem}"
  export NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-$AWS_EMULATOR_DIR/ca.pem}"
fi

# Empêche le SDK de contacter les métadonnées EC2 et d'injecter des préfixes
# d'hôte incompatibles avec l'émulateur local.
export AWS_EC2_METADATA_DISABLED="true"
export AWS_DISABLE_HOST_PREFIX_INJECTION="true"

# La chaîne de credentials doit passer par le fichier émulateur, pas par des
# clés statiques/rôles hérités de l'environnement shell.
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_PROFILE   AWS_WEB_IDENTITY_TOKEN_FILE AWS_ROLE_ARN AWS_ROLE_SESSION_NAME   AWS_CONTAINER_CREDENTIALS_FULL_URI AWS_CONTAINER_CREDENTIALS_RELATIVE_URI   AWS_CONTAINER_AUTHORIZATION_TOKEN AWS_CONTAINER_AUTHORIZATION_TOKEN_FILE

echo "AWS emulator env chargé (endpoint=${AWS_ENDPOINT_URL}, region=${AWS_REGION}, bucket=${AWS_S3_BUCKET}, dir=${AWS_EMULATOR_DIR})"
