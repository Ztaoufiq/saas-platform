#!/usr/bin/env bash
# Collecte read-only de preuves de dry-run/cutover AWS (sans secrets, sans appel API AWS / réseau).
#
# Usage:
#   ./scripts/aws-cutover-evidence.sh [--output-dir <dir>] [--image-tag <tag>]... [--sbom <path>]...
#
# Exemples:
#   ./scripts/aws-cutover-evidence.sh
#   ./scripts/aws-cutover-evidence.sh --output-dir ./evidence/dryrun-1 \
#     --image-tag "api=<sha>" --image-tag "web=<sha>" --image-tag "search=<sha>" \
#     --sbom ./sbom/api.cdx.json
#
# Garanties:
# - Aucun secret lu/affiché (pas d'env dump, pas de fichiers .env, pas d'AWS/SM/K8s secrets).
# - Aucun appel API AWS / aucun réseau requis (les commandes `--version` sont locales) ; aucun terraform plan/apply, aucun helm template/install/upgrade.
# - Outils optionnels: si absent, la sortie indique "N/A".

set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: ./scripts/aws-cutover-evidence.sh [--output-dir <dir>] [--image-tag <tag>]... [--sbom <path>]...

Collecte des preuves locales non sensibles pour un dry-run/cutover.
  --output-dir <dir>   Répertoire de sortie (défaut: ./evidence/aws-cutover-<UTC>)
  --image-tag <tag>    Tag/image digest de référence (répétable, ex: api=123abc)
  --sbom <path>        Chemin SBOM à inventorier/copier si présent (répétable)
  -h, --help           Affiche cette aide
USAGE
}

OUTPUT_DIR=""
declare -a IMAGE_TAGS=()
declare -a SBOMS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --output-dir)
      [[ $# -ge 2 ]] || { echo "Missing value for --output-dir" >&2; exit 2; }
      OUTPUT_DIR="$2"
      shift 2
      ;;
    --image-tag)
      [[ $# -ge 2 ]] || { echo "Missing value for --image-tag" >&2; exit 2; }
      IMAGE_TAGS+=("$2")
      shift 2
      ;;
    --sbom)
      [[ $# -ge 2 ]] || { echo "Missing value for --sbom" >&2; exit 2; }
      SBOMS+=("$2")
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

utc_now() {
  date -u +"%Y-%m-%dT%H:%M:%SZ"
}

timestamp_compact() {
  date -u +"%Y%m%dT%H%M%SZ"
}

if [[ -z "$OUTPUT_DIR" ]]; then
  OUTPUT_DIR="./evidence/aws-cutover-$(timestamp_compact)"
fi

mkdir -p "$OUTPUT_DIR"

log() {
  printf '[evidence] %s\n' "$*"
}

record_cmd() {
  local name="$1"
  shift
  local outfile="$OUTPUT_DIR/${name}.txt"
  {
    echo "# command: $*"
    echo "# captured_at_utc: $(utc_now)"
    if command -v "$1" >/dev/null 2>&1; then
      "$@" 2>&1 || echo "# exit_code: $?"
    else
      echo "N/A: '$1' not found in PATH"
    fi
  } >"$outfile"
}

record_note() {
  local name="$1"
  local content="$2"
  printf '%s\n' "$content" >"$OUTPUT_DIR/${name}.txt"
}

log "output directory: $OUTPUT_DIR"
record_note "capture-start-utc" "$(utc_now)"

# Git provenance (local, read-only)
record_cmd "git-rev-parse-head" git rev-parse HEAD
record_cmd "git-branch-show-current" git branch --show-current
record_cmd "git-status-porcelain" git status --porcelain
record_cmd "git-log-1" git log -1 --oneline --decorate

# Tool versions (optional, local only)
record_cmd "terraform-version" terraform version
record_cmd "helm-version" helm version
record_cmd "kubectl-client-version" kubectl version --client --output=yaml
record_cmd "aws-version" aws --version
record_cmd "docker-version" docker version
record_cmd "node-version" node --version
record_cmd "npm-version" npm --version

# Operator-supplied references (no network lookup)
{
  echo "# captured_at_utc: $(utc_now)"
  if [[ ${#IMAGE_TAGS[@]} -eq 0 ]]; then
    echo "N/A: no --image-tag provided"
  else
    printf '%s\n' "${IMAGE_TAGS[@]}"
  fi
} >"$OUTPUT_DIR/image-tags.txt"

{
  echo "# captured_at_utc: $(utc_now)"
  if [[ ${#SBOMS[@]} -eq 0 ]]; then
    echo "N/A: no --sbom provided"
  else
    for sbom in "${SBOMS[@]}"; do
      if [[ -f "$sbom" ]]; then
        size_bytes="$(wc -c <"$sbom" | tr -d ' ')"
        sha256="N/A"
        if command -v sha256sum >/dev/null 2>&1; then
          sha256="$(sha256sum "$sbom" | awk '{print $1}')"
        elif command -v shasum >/dev/null 2>&1; then
          sha256="$(shasum -a 256 "$sbom" | awk '{print $1}')"
        fi
        printf 'PRESENT\t%s\tbytes=%s\tsha256=%s\n' "$sbom" "$size_bytes" "$sha256"
        cp "$sbom" "$OUTPUT_DIR/$(basename "$sbom")"
      else
        printf 'MISSING\t%s\n' "$sbom"
      fi
    done
  fi
} >"$OUTPUT_DIR/sbom-inventory.txt"

# Small manifest for humans
{
  echo "capture_start_utc=$(cat "$OUTPUT_DIR/capture-start-utc.txt")"
  echo "capture_end_utc=$(utc_now)"
  echo "output_dir=$OUTPUT_DIR"
  echo "git_head=$(git rev-parse HEAD 2>/dev/null || echo N/A)"
  echo "files:"
  ls -1 "$OUTPUT_DIR" | sed 's/^/  - /'
} >"$OUTPUT_DIR/manifest.txt"

log "evidence captured in $OUTPUT_DIR"
log "review manifest: $OUTPUT_DIR/manifest.txt"
