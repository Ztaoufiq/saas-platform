#!/usr/bin/env bash
# Bootstrap OpenSearch (AWS OpenSearch Service) FGAC / Security API: create a
# least-privilege internal user + role + role mapping for the search service.
#
# Prerequisites:
#   - curl, jq
#   - Network access to the OpenSearch VPC endpoint (run from a bastion, EKS pod,
#     or a host with VPC routing). This script does NOT expose secrets.
#   - Master (admin) credentials for the internal user database (FGAC enabled).
#
# Usage (example):
#   export OPENSEARCH_ENDPOINT="https://search-xxx.region.es.amazonaws.com"
#   export OPENSEARCH_MASTER_USER="saas-search-admin"
#   export OPENSEARCH_MASTER_PASSWORD="$(aws secretsmanager get-secret-value \
#     --secret-id <name>/opensearch-admin --query SecretString --output text | jq -r .password)"
#   export OPENSEARCH_APP_USERNAME="saas_search_app"
#   export OPENSEARCH_APP_PASSWORD="$(aws secretsmanager get-secret-value \
#     --secret-id <name>/opensearch --query SecretString --output text | jq -r .password)"
#   export OPENSEARCH_APP_INDEX_PATTERN="search_documents*"
#   bash scripts/opensearch-bootstrap.sh
#
# The script is idempotent (PUT upserts role/user/mapping).
set -euo pipefail

for cmd in curl jq; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "error: '$cmd' is required but not installed" >&2
    exit 1
  }
done

: "${OPENSEARCH_ENDPOINT:?OPENSEARCH_ENDPOINT is required (https://...)}"
: "${OPENSEARCH_MASTER_USER:?OPENSEARCH_MASTER_USER is required}"
: "${OPENSEARCH_MASTER_PASSWORD:?OPENSEARCH_MASTER_PASSWORD is required}"
: "${OPENSEARCH_APP_USERNAME:?OPENSEARCH_APP_USERNAME is required}"
: "${OPENSEARCH_APP_PASSWORD:?OPENSEARCH_APP_PASSWORD is required}"

INDEX_PATTERN="${OPENSEARCH_APP_INDEX_PATTERN:-search_documents*}"
if [[ ! "${INDEX_PATTERN}" =~ ^[a-zA-Z0-9_.*-]+$ ]]; then
  echo "error: OPENSEARCH_APP_INDEX_PATTERN contains unsupported characters: ${INDEX_PATTERN}" >&2
  exit 1
fi

ENDPOINT="${OPENSEARCH_ENDPOINT%/}"
AUTH=(-u "${OPENSEARCH_MASTER_USER}:${OPENSEARCH_MASTER_PASSWORD}")

# PUT helper: fails loudly (non-zero) on any HTTP/transport error instead of
# silently continuing, so a partial bootstrap never reports success.
put() {
  local path="$1"
  local body="$2"
  local label="$3"
  echo "=> PUT ${path} (${label})"
  if ! curl -sS --fail "${AUTH[@]}" -X PUT "${ENDPOINT}${path}" \
    -H "Content-Type: application/json" \
    -d "${body}" | jq .; then
    echo "error: failed to provision ${label}" >&2
    exit 1
  fi
}

echo "Bootstrapping OpenSearch security at ${ENDPOINT} (index pattern: ${INDEX_PATTERN})"

ROLE_PAYLOAD=$(cat <<EOF
{
  "cluster_permissions": [],
  "index_permissions": [
    {
      "index_patterns": ["${INDEX_PATTERN}"],
      "allowed_actions": [
        "indices:data/read/search",
        "indices:data/read/get",
        "indices:data/read/msearch",
        "indices:data/read/count",
        "indices:data/write/index",
        "indices:data/write/update",
        "indices:data/write/bulk",
        "indices:data/write/delete",
        "indices:admin/mapping/get",
        "indices:admin/refresh",
        "indices:admin/create",
        "indices:admin/exists"
      ]
    }
  ],
  "tenant_permissions": []
}
EOF
)

put "/_plugins/_security/api/roles/saas_search_app" "${ROLE_PAYLOAD}" "role saas_search_app"

USER_PAYLOAD=$(jq -n --arg pw "${OPENSEARCH_APP_PASSWORD}" '{
  password: $pw,
  opendistro_security_roles: ["saas_search_app"],
  backend_roles: [],
  attributes: {}
}')

put "/_plugins/_security/api/internalusers/${OPENSEARCH_APP_USERNAME}" "${USER_PAYLOAD}" "internal user ${OPENSEARCH_APP_USERNAME}"

MAPPING_PAYLOAD=$(jq -n --arg user "${OPENSEARCH_APP_USERNAME}" '{users: [$user]}')
put "/_plugins/_security/api/rolesmapping/saas_search_app" "${MAPPING_PAYLOAD}" "role mapping saas_search_app"

echo "Done. Verify with: curl -sS -u <app_user>:<app_pass> ${ENDPOINT}/_cluster/health"