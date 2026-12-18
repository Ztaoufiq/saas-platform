#!/usr/bin/env bash
# Smoke e2e local contre l'émulateur AWS officiel (aws-emulator).
#
# Usage:
#   bash scripts/aws-emulator-smoke.sh
#
# Ou en réutilisant un shell déjà configuré:
#   source scripts/aws-emulator-env.sh
#   bash scripts/aws-emulator-smoke.sh
#
# Ce smoke est DEV/TEST uniquement. Il ne prouve NI IAM, NI sécurité réseau,
# NI conformité production. La fidélité de l'émulateur est variable.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ -z "${AWS_ENDPOINT_URL:-}" ]]; then
  # shellcheck source=./aws-emulator-env.sh
  source "${SCRIPT_DIR}/aws-emulator-env.sh"
fi

cd "${ROOT_DIR}"

bash scripts/aws-emulator-bootstrap.sh
node scripts/aws-emulator-smoke.mjs
