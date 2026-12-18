#!/usr/bin/env bash
# Bootstrap des ressources minimales sur l'émulateur AWS local (aws-emulator).
#
# Usage:
#   source scripts/aws-emulator-env.sh
#   bash scripts/aws-emulator-bootstrap.sh
#
# - S3: crée le bucket (idempotent)
# - SES: crée/vérifie l'identité expéditeur (idempotent)
# - SQS: non utilisé (décision AWS-6, BullMQ/Redis conservé)
#
# Préfère AWS CLI si disponible; fallback Node.js (@aws-sdk) sinon.
# Dev/test uniquement. Ne JAMAIS pointer vers un environnement réel.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

# Charge l'environnement émulateur si les variables requises ne sont pas déjà présentes.
if [[ -z "${AWS_ENDPOINT_URL:-}" ]]; then
  # shellcheck source=./aws-emulator-env.sh
  source "${SCRIPT_DIR}/aws-emulator-env.sh"
fi

: "${AWS_ENDPOINT_URL:?AWS_ENDPOINT_URL requis (source scripts/aws-emulator-env.sh)}"
: "${AWS_REGION:=${AWS_DEFAULT_REGION:-eu-west-1}}"
: "${AWS_S3_BUCKET:=saas-assets-local}"
: "${SES_FROM:=${AWS_SES_FROM_ADDRESS:-noreply@example.test}}"
export AWS_REGION AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-$AWS_REGION}" AWS_S3_BUCKET SES_FROM

endpoint_host=""
endpoint_host="$(printf '%s' "${AWS_ENDPOINT_URL}" | sed -E 's#^[a-zA-Z]+://##; s#/.*$##; s#:.*$##; s#^\[##; s#\]$##' | tr '[:upper:]' '[:lower:]')"
allow_non_local="${ALLOW_NON_LOCAL_AWS_ENDPOINT:-false}"
if [[ "${allow_non_local}" != "true" ]]; then
  case "${endpoint_host}" in
    localhost|127.0.0.1|::1) ;;
    *)
      echo "[bootstrap] Refus: endpoint non local (${AWS_ENDPOINT_URL}). Dev/test émulateur uniquement." >&2
      echo "[bootstrap] Pour forcer explicitement (déconseillé): ALLOW_NON_LOCAL_AWS_ENDPOINT=true" >&2
      exit 1
      ;;
  esac
fi

echo "[bootstrap] cible=${AWS_ENDPOINT_URL} region=${AWS_REGION} bucket=${AWS_S3_BUCKET} ses_from=${SES_FROM}"

if command -v aws >/dev/null 2>&1; then
  echo "[bootstrap] utilisation de AWS CLI"

  if aws --endpoint-url "${AWS_ENDPOINT_URL}" --region "${AWS_REGION}" s3api head-bucket --bucket "${AWS_S3_BUCKET}" >/dev/null 2>&1; then
    echo "[bootstrap] S3 bucket déjà présent: ${AWS_S3_BUCKET}"
  else
    if aws --endpoint-url "${AWS_ENDPOINT_URL}" --region "${AWS_REGION}" s3api create-bucket --bucket "${AWS_S3_BUCKET}" >/dev/null 2>&1; then
      echo "[bootstrap] S3 bucket créé: ${AWS_S3_BUCKET}"
    else
      # Idempotence: bucket déjà existant / possédé.
      if aws --endpoint-url "${AWS_ENDPOINT_URL}" --region "${AWS_REGION}" s3api head-bucket --bucket "${AWS_S3_BUCKET}" >/dev/null 2>&1; then
        echo "[bootstrap] S3 bucket déjà existant: ${AWS_S3_BUCKET}"
      else
        echo "[bootstrap] échec création bucket S3" >&2
        exit 1
      fi
    fi
  fi

  if aws --endpoint-url "${AWS_ENDPOINT_URL}" --region "${AWS_REGION}" sesv2 get-email-identity --email-identity "${SES_FROM}" >/dev/null 2>&1; then
    echo "[bootstrap] Identité SES déjà présente: ${SES_FROM}"
  else
    if aws --endpoint-url "${AWS_ENDPOINT_URL}" --region "${AWS_REGION}" sesv2 create-email-identity --email-identity "${SES_FROM}" >/dev/null 2>&1; then
      echo "[bootstrap] Identité SES créée: ${SES_FROM}"
    else
      if aws --endpoint-url "${AWS_ENDPOINT_URL}" --region "${AWS_REGION}" sesv2 get-email-identity --email-identity "${SES_FROM}" >/dev/null 2>&1; then
        echo "[bootstrap] Identité SES déjà existante: ${SES_FROM}"
      else
        echo "[bootstrap] échec création identité SES (aws cli). Vérifier que l'émulateur expose SESv2." >&2
        exit 1
      fi
    fi
  fi

  echo "[bootstrap] OK (aws cli)"
  exit 0
fi

echo "[bootstrap] AWS CLI introuvable; fallback Node.js (@aws-sdk)" >&2
if ! command -v node >/dev/null 2>&1; then
  echo "[bootstrap] node introuvable. Installer AWS CLI ou Node.js + dépendances du repo." >&2
  exit 1
fi

cd "${ROOT_DIR}"
node scripts/aws-emulator-bootstrap.mjs
