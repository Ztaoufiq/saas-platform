#!/usr/bin/env bash
# Runtime smoke checks against deployed endpoints (no secrets, read-only).
# Usage:
#   API_BASE_URL=https://api.example.com \
#   SEARCH_BASE_URL=https://search.example.com \
#   ./scripts/smoke-runtime.sh
#
# Optional:
#   API_HEALTH_PATH=/api/v1/health
#   SEARCH_METRICS_PATH=/api/v1/metrics
#   CURL_TIMEOUT_SECONDS=10
#   SKIP_SEARCH=1

set -euo pipefail

CURL_TIMEOUT_SECONDS="${CURL_TIMEOUT_SECONDS:-10}"
API_BASE_URL="${API_BASE_URL:-http://127.0.0.1:3001}"
API_HEALTH_PATH="${API_HEALTH_PATH:-/api/v1/health}"
SEARCH_BASE_URL="${SEARCH_BASE_URL:-http://127.0.0.1:3003}"
SEARCH_METRICS_PATH="${SEARCH_METRICS_PATH:-/api/v1/metrics}"
SKIP_SEARCH="${SKIP_SEARCH:-0}"

failed=0

check_endpoint() {
  local label="$1"
  local url="$2"
  local min_status="${3:-200}"
  local max_status="${4:-399}"

  local http_code
  if ! http_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time "$CURL_TIMEOUT_SECONDS" "$url")"; then
    echo "[smoke] FAIL ${label}: request error (${url})" >&2
    failed=1
    return
  fi

  if [[ "$http_code" -lt "$min_status" || "$http_code" -gt "$max_status" ]]; then
    echo "[smoke] FAIL ${label}: HTTP ${http_code} (${url})" >&2
    failed=1
    return
  fi

  echo "[smoke] OK   ${label}: HTTP ${http_code}"
}

check_endpoint "api-health" "${API_BASE_URL%/}${API_HEALTH_PATH}" 200 299

if [[ "$SKIP_SEARCH" != "1" ]]; then
  check_endpoint "search-metrics" "${SEARCH_BASE_URL%/}${SEARCH_METRICS_PATH}" 200 299
fi

if [[ "$failed" -ne 0 ]]; then
  echo "[smoke] one or more checks failed" >&2
  exit 1
fi

echo "[smoke] all checks passed"
