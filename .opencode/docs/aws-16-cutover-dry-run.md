# AWS-16 — Répétition / dry-run de cutover (RPO/RTO, restauration, rollback)

## 1. Objet / statut

- **Tâche** : AWS-16 — Répétition / dry-run de cutover.
- **Objectif** : produire un **kit exécutable** pour répéter le cutover décrit en AWS-15, mesurer **RPO/RTO réels**, prouver la restauration RDS/DocumentDB, valider les données, simuler la bascule DNS/ALB et démontrer un rollback mesurable et réversible.
- **Statut de ce document** : **runbook de préparation/exécution côté opérateur**. Ce document **ne contient aucun résultat d'exécution**. Les mesures RPO/RTO, horodatages, IDs de snapshots, digests d'images, sorties de commandes et verdicts Go/No-Go doivent être consignés dans le journal d'évidence lors d'un dry-run réel.
- **Environnement de rédaction** : aucun cluster AWS/DB/Redis/OpenSearch accessible, aucun secret disponible, aucune exécution réelle effectuée. Les commandes sont **à exécuter par un opérateur habilité** dans un environnement contrôlé.
- **Source d'autorité cutover** : `.opencode/docs/aws-15-cutover-runbook.md` (stratégie, gates, rollback, décommissionnement). Ce document AWS-16 ajoute la **répétition mesurée** et les **preuves**.

## 2. Périmètre / non-objectifs

### Périmètre

- **Cible du dry-run** : environnement **staging** ou **prod-like isolé** (compte/cluster/réseau dédiés ou clairement séparés de la production). Le dry-run doit reproduire la topologie prod (EKS, RDS, DocumentDB, ElastiCache, OpenSearch, S3, SES sandbox/identité de test, Secrets Manager, IRSA, ALB/DNS).
- **Composants concernés** (état réel du repo) :
  - API NestJS (`apps/api`, chart `infra/helm/api/`, migration hook `infra/helm/api/templates/migration-job.yaml` exécutant `node apps/api/scripts/migrate.js run`).
  - Service search (`apps/search`, chart `infra/helm/search/`, deployments `search-api` + `search-worker`, même image, port HTTP 3003).
  - Web Next.js (`apps/web`, chart `infra/helm/web/`).
  - Infra Terraform `infra/terraform/` (RDS `rds.tf`, DocumentDB `documentdb.tf`, ElastiCache `elasticache.tf`, OpenSearch `opensearch.tf`, S3 `s3.tf`, IRSA `irsa.tf`, CI OIDC `ci-oidc.tf`, observabilité `observability.tf`, backend `backend.tf`).
  - CI GitLab `.gitlab-ci.yml` (build images ECR, `helm lint/template`, `terraform validate/plan` manuel, smoke manuel).
  - Smoke runtime read-only `scripts/smoke-runtime.sh`.

### Non-objectifs / interdits

- **Aucune exécution réelle** dans ce repo/CI sans environnement cible et habilitations.
- **Aucun secret** dans la doc, les commandes, les captures ou les artefacts (pas de token, mot de passe, ARN sensible contextualisé inutilement, clé AWS, `.env`).
- **Aucune clé AWS statique** ; accès AWS uniquement via identité assumée (SSO/STS/OIDC) avec permissions minimales.
- **Pas de dual-write DB** (PostgreSQL/DocumentDB). Toute restauration DB se fait dans un **environnement isolé** (instance/cluster restauré séparé), jamais en écrasant la cible active sans procédure de rollback validée.
- **Pas de bascule DNS/ALB réelle en production** pendant le dry-run : utiliser un environnement isolé, un poids DNS faible, un hostname de dry-run, ou une simulation contrôlée.
- **Pas de modification** du code applicatif, des manifests Helm/Terraform, de la CI, ni du tracker `.opencode/TASKS.md` pour AWS-16 (ce kit est documentaire + script de collecte de preuves).
- **Ne pas activer l'émulateur AWS en staging/prod** (`AWS_USE_EMULATOR` interdit/false, `AWS_ENDPOINT_URL` vide) — guards fail-fast côté API/search.

## 3. Prérequis

### 3.1 Accès & rôles

| Rôle | Responsabilité | Requis pendant dry-run |
|---|---|---|
| Owner release / cutover | Décision Go/No-Go, pilote le runbook, signe le verdict | Oui |
| Owner rollback | Autorité explicite pour déclencher le rollback | Oui (nommé avant T-0) |
| Ops/Platform (EKS/Terraform/Helm) | Apply/rollback infra & charts, accès cluster | Oui |
| DBA/Data owner | Validation RDS/DocumentDB, restauration, comptages/checksums | Oui |
| Search owner | Validation OpenSearch/indexation/reconcile | Oui |
| Sec/Observabilité | Vérification secrets/IRSA/logs/alarmes, absence de fuite | Oui |
| On-call applicatif | Smoke métier, support incident | Oui |

Règle : **pas de dry-run sans owner rollback nommé** et canal d'incident ouvert.

### 3.2 Outils locaux (poste opérateur)

Le script `scripts/aws-cutover-evidence.sh` capture les versions disponibles. Outils attendus (N/A accepté hors dry-run réel, mais requis pour exécution réelle) :

- `bash`, `git`, `date`, `sha256sum` ou `shasum`.
- `aws` CLI v2 (identité déjà authentifiée via SSO/STS/OIDC ; ne pas exporter de clés statiques).
- `kubectl` (contexte pointant vers le cluster cible).
- `helm` v3.
- `terraform` (version cohérente avec `.gitlab-ci.yml` / modules).
- `docker` (optionnel, version/présence locale ; `scripts/aws-cutover-evidence.sh` collecte déjà `docker version` si présent).
- `jq` (recommandé pour parser les sorties JSON).
- `psql` (optionnel, validation SQL read-only sur instance restaurée/isolée).
- `mongosh` (optionnel, validation DocumentDB read-only sur instance restaurée/isolée).
- `curl`.

### 3.3 Préconditions techniques

- AWS-0..AWS-15 livrés et validés (voir `.opencode/TASKS.md` / audit).
- Artefacts CI connus : SHA Git, tags images ECR API/Web/Search (`.gitlab-ci.yml`, job `docker`, tags `$CI_COMMIT_SHORT_SHA` + `latest`).
- Backend Terraform accessible (`infra/terraform/backend.tf` : S3 + DynamoDB lock) — **lecture/plan seulement** pendant la collecte de preuves initiale.
- Secrets AWS Secrets Manager présents (voir `infra/terraform/outputs.tf` : `search_reader_secret_*`, `docdb_secret_*`, `redis_secret_*`, `opensearch_*_secret_*`).
- Charts Helm lintables : `infra/helm/api`, `infra/helm/search`, `infra/helm/web`.
- Accès réseau autorisé (poste bastion/runner VPC) pour les contrôles DB/cluster privés.
- Sauvegardes activées : RDS PITR + snapshots (`infra/terraform/rds.tf` : `backup_retention_period`, `skip_final_snapshot`, `final_snapshot_identifier`) ; DocumentDB snapshots/PITR (`infra/terraform/documentdb.tf` : `backup_retention_period`, `skip_final_snapshot`) ; OpenSearch snapshot (`infra/terraform/opensearch.tf` : `snapshot_options`).
- Fenêtre de changement confirmée (dry-run) + environnement isolé provisionné.

### 3.4 Variables d'environnement / config à vérifier (réelles)

Ne jamais afficher les valeurs sensibles. Vérifier uniquement la **présence/cohérence**.

**API (`apps/api/src/config/env.validation.ts`, `infra/helm/api/values.yaml`) :**
- `NODE_ENV`, `PORT`, `API_PREFIX`, `API_VERSION`.
- PostgreSQL : `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_SSL` (true en cible managée), `POSTGRES_SSL_REJECT_UNAUTHORIZED`, `POSTGRES_SSL_CA_PATH` (si CA monté), `POSTGRES_POOL_*`.
- Mongo/DocumentDB : `MONGO_URI` (secret), `MONGO_TLS` (true), `MONGO_TLS_REJECT_UNAUTHORIZED`, `MONGO_TLS_CA_PATH` (CA bundle monté), `MONGO_RETRY_WRITES=false` (DocumentDB), `MONGO_REPLICA_SET=rs0`, `MONGO_READ_PREFERENCE`.
- Redis/ElastiCache : `REDIS_URL`/`REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD` (secret), `REDIS_TLS` (true), `REDIS_TLS_CA_PATH` si requis.
- Auth : `JWT_SECRET` (secret, >= 16 chars), `JWT_EXPIRES_IN`, `REFRESH_TOKEN_EXPIRES_IN`, `OAUTH_*` (secrets/config).
- AWS : `AWS_REGION`/`AWS_DEFAULT_REGION` (défaut `eu-west-1`), `AWS_USE_EMULATOR=false` (ou unset), `AWS_ENDPOINT_URL` vide. **Interdit en prod/staging** si émulateur/endpoint custom.
- Email : `EMAIL_PROVIDER=ses` (strict prod/staging), `SES_FROM` (identité vérifiée), `SES_CONFIGURATION_SET` optionnel.
- Rate limit / proxy : `THROTTLE_ENABLED=true` (kill-switch interdit prod/staging), `THROTTLE_TTL_SECONDS`, `THROTTLE_LIMIT`, `TRUST_PROXY` (ALB = 1 saut à confirmer).
- Observabilité : `CLOUDWATCH_EMF_ENABLED` (opt-in), `CLOUDWATCH_METRICS_NAMESPACE`, `PROMETHEUS_ENABLED`.
- Workers : `WORKERS_ENABLED` (cohérent avec le mode choisi : API consomme audit/email si `true`, worker dédié si `false`).

**Search (`apps/search/src/config/search-config.ts`, `infra/helm/search/values.yaml`) :**
- `ELASTICSEARCH_URL` (HTTPS OpenSearch), `ELASTICSEARCH_USER`/`ELASTICSEARCH_PASS` (secrets), `ELASTICSEARCH_INDEX`, `ELASTICSEARCH_REQUEST_TIMEOUT_MS`.
- `POSTGRES_RO_HOST/PORT/USER/DB/PASSWORD` (secret, rôle `search_reader` least privilege).
- `MONGO_URI` (secret, dédup `search_processed_events`), `SEARCH_DEDUP_TTL_SECONDS`.
- `SEARCH_REINDEX_INTERVAL_MS`, `SEARCH_REINDEX_BATCH_SIZE`.
- `JWT_SECRET` (même secret partagé pour vérification JWT), `THROTTLE_*`, `TRUST_PROXY`, `CORS_ORIGINS`.
- `REDIS_*` / TLS / AUTH pour BullMQ `search` / `search.reconcile`.

**Web (`infra/helm/web/values.yaml`) :** `NEXT_PUBLIC_API_URL` (build-time) et URL ingress.

## 4. Planning du dry-run

### 4.1 Fenêtre (modèle à remplir)

| Champ | Valeur (à renseigner) |
|---|---|
| ID dry-run | `DRYRUN-YYYYMMDD-<env>-<seq>` |
| Date/heure début (UTC) | `<à remplir>` |
| Date/heure fin prévue (UTC) | `<à remplir>` |
| Environnement | `staging` / `prod-like isolé` (préciser) |
| Région AWS | `<ex: eu-west-1>` |
| Cluster EKS / namespace | `<à remplir>` |
| Owner release | `<nom>` |
| Owner rollback | `<nom>` |
| DBA/Data owner | `<nom>` |
| Canal incident | `<lien/canal>` |
| SHA Git / tags images | `<à remplir>` |
| Verdict Go/No-Go | `GO` / `NO-GO` / `ABORTED` (avec motif) |

### 4.2 Séquencement recommandé

| Phase | Durée indicative (à mesurer) | Objectif |
|---|---:|---|
| T-24h à T-2h | variable | Préchecks, backups, collecte baseline, plan TF/Helm |
| T-2h à T-1h | variable | Go/No-Go, freeze contrôlé (env isolé), snapshot pré-cutover |
| T-0 | horodaté | Début cutover (migration + déploiement + bascule simulée) |
| T+validation | horodaté | Smoke + validation données + search + S3/SES |
| T+rollback test | horodaté | Exercice rollback (app puis données si applicable) |
| Post-mortem | J+1 max | RPO/RTO mesurés, écarts, actions |

> Les durées sont **à mesurer** pendant le dry-run. Ne pas recopier d'estimation comme résultat.

## 5. Procédure de dry-run (pas-à-pas)

### 5.0 Initialiser le journal d'évidence

```bash
# Poste opérateur, à la racine du repo (read-only)
export DRYRUN_ID="DRYRUN-YYYYMMDD-staging-01"
export EVIDENCE_DIR="./evidence/${DRYRUN_ID}"
mkdir -p "$EVIDENCE_DIR"

# Collecte locale non sensible (git, versions outils, tags images/SBOM si fournis)
./scripts/aws-cutover-evidence.sh \
  --output-dir "$EVIDENCE_DIR/local" \
  --image-tag "api=<ECR_REGISTRY>/<ECR_REPOSITORY_API>:<CI_COMMIT_SHORT_SHA>" \
  --image-tag "web=<ECR_REGISTRY>/<ECR_REPOSITORY_WEB>:<CI_COMMIT_SHORT_SHA>" \
  --image-tag "search=<ECR_REGISTRY>/<ECR_REPOSITORY_SEARCH>:<CI_COMMIT_SHORT_SHA>"
```

Preuves à conserver : `manifest.txt`, `git-rev-parse-head.txt`, `image-tags.txt`, `sbom-inventory.txt`.

### 5.1 Préchecks (Go/No-Go)

```bash
# Identité AWS (sans afficher de secrets) — doit correspondre au bon compte/rôle
aws sts get-caller-identity --output json | tee "$EVIDENCE_DIR/aws-identity.json"

# Contexte Kubernetes
kubectl config current-context | tee "$EVIDENCE_DIR/kube-context.txt"
kubectl get nodes -o wide | tee "$EVIDENCE_DIR/kube-nodes.txt"

# Terraform (lecture seule)
cd infra/terraform
terraform version | tee "$EVIDENCE_DIR/terraform-version.txt"
terraform fmt -check -recursive
terraform init -input=false \
  -backend-config="bucket=<TF_STATE_BUCKET>" \
  -backend-config="key=<TF_STATE_KEY>" \
  -backend-config="dynamodb_table=<TF_LOCK_TABLE>" \
  -backend-config="region=<AWS_REGION>"
terraform validate -no-color | tee "$EVIDENCE_DIR/terraform-validate.txt"
terraform plan -input=false -no-color -out="$EVIDENCE_DIR/tfplan.binary" | tee "$EVIDENCE_DIR/terraform-plan.txt"
cd -

# Helm (rendu local / lint — pas d'installation)
helm version | tee "$EVIDENCE_DIR/helm-version.txt"
helm lint infra/helm/api infra/helm/search infra/helm/web | tee "$EVIDENCE_DIR/helm-lint.txt"
```

> ⚠️ **`terraform plan` / `tfplan.binary` / `terraform-plan.txt` sont sensibles par défaut** (peuvent contenir valeurs, IDs, ARNs, noms de ressources, parfois des attributs sensibles selon providers/state). Les stocker uniquement dans un coffre d'évidence à accès restreint ; **ne pas les uploader en CI public ni en artifact public**. Préférer un **résumé rédigé** + hash/horodatage (`sha256sum tfplan.binary`, horodatage UTC) comme preuve partageable. Ne jamais joindre un plan brut non assaini à un ticket/chat/log public.

**Gate Go/No-Go** : reprendre la checklist section 2 de `.opencode/docs/aws-15-cutover-runbook.md`. Consigner la décision, l'heure UTC, le nom de l'owner.

### 5.2 Baseline avant freeze (mesure RPO)

Capturer une baseline horodatée **avant** le gel des écritures. Ces valeurs servent de référence RPO/RTO et de validation post-cutover.

```bash
# Horodatage de référence
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T0-baseline-utc.txt"

# API/Search health (read-only)
API_BASE_URL="https://<api-staging-or-dryrun>" \
SEARCH_BASE_URL="https://<search-staging-or-dryrun>" \
./scripts/smoke-runtime.sh | tee "$EVIDENCE_DIR/smoke-baseline.txt"

# Métriques (preuve de santé avant changement) — ne pas stocker de payload sensible
curl -fsS -D "$EVIDENCE_DIR/api-metrics-headers.txt" \
  "https://<api>/api/v1/metrics" -o "$EVIDENCE_DIR/api-metrics.txt"
curl -fsS -D "$EVIDENCE_DIR/search-metrics-headers.txt" \
  "https://<search>/api/v1/metrics" -o "$EVIDENCE_DIR/search-metrics.txt"
```

**Comptages SQL de référence (read-only, environnement isolé/replica/staging)** — à exécuter avec un compte read-only (`search_reader` ou équivalent DBA read-only), jamais avec un compte admin applicatif dans les logs :

```sql
-- À exécuter via psql read-only. Sauvegarder la sortie horodatée.
SELECT now() AT TIME ZONE 'utc' AS captured_at_utc;
SELECT 'tenants' AS table_name, count(*) FROM tenants;
SELECT 'users' AS table_name, count(*) FROM users;
SELECT 'projects' AS table_name, count(*) FROM projects;
SELECT 'invoices' AS table_name, count(*) FROM invoices;
SELECT 'subscriptions' AS table_name, count(*) FROM subscriptions;
SELECT 'workflows' AS table_name, count(*) FROM workflows;
SELECT 'project_attachments' AS table_name, count(*) FROM project_attachments;
SELECT 'outbox' AS table_name, count(*), status FROM outbox GROUP BY status ORDER BY status;
```

Conserver la sortie dans `$EVIDENCE_DIR/db-counts-prefreeze.tsv` (ou `.txt`). Pour les checksums, préférer des checksums applicatifs/métier convenus (ex. somme de contrôles par tenant sur IDs) plutôt que des dumps bruts.

**Mongo/DocumentDB (read-only)** — exemple d'inventaire (adapter les noms de collections réels) :

```javascript
// mongosh --tls --tlsCAFile <ca> --retryWrites false <uri> --eval '...'
db.getCollectionNames();
db.getCollection('audit_logs').estimatedDocumentCount();
db.getCollection('search_processed_events').estimatedDocumentCount();
```

Sauvegarder la sortie dans `$EVIDENCE_DIR/mongo-counts-prefreeze.txt`.

### 5.3 Freeze des écritures (dry-run)

Objectif : rendre le point de cohérence mesurable.

- Activer le mode maintenance (ingress / flag applicatif / blocage mutations au niveau ALB-WAF selon le mécanisme de l'environnement).
- Confirmer qu'aucune écriture métier n'est en cours (requêtes HTTP en baisse, workers drainés).
- Noter `T_freeze_start_utc` et `T_freeze_effective_utc`.

```bash
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-freeze-start-utc.txt"
# Exemple (adapter au namespace/release) :
kubectl -n <namespace> scale deploy/<api-deployment> --replicas=0
kubectl -n <namespace> get pods -o wide | tee "$EVIDENCE_DIR/pods-after-freeze.txt"
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-freeze-effective-utc.txt"
```

> En dry-run sur staging isolé, le freeze peut être simulé par mise à l'échelle/maintenance. En production réelle, suivre la fenêtre validée AWS-15.

### 5.4 Snapshots / points de restauration (preuve)

Prendre ou confirmer les snapshots **avant** migration/cutover. C'est le point de base RPO.

```bash
# RDS (snapshot manuel)
aws rds create-db-snapshot \
  --db-instance-identifier <rds-instance-id> \
  --db-snapshot-identifier "${DRYRUN_ID,,}-rds-precutover" \
  --region <region> | tee "$EVIDENCE_DIR/rds-create-snapshot.json"

aws rds describe-db-snapshots \
  --db-snapshot-identifier "${DRYRUN_ID,,}-rds-precutover" \
  --region <region> | tee "$EVIDENCE_DIR/rds-snapshot-status.json"

# DocumentDB (snapshot manuel cluster)
aws docdb create-db-cluster-snapshot \
  --db-cluster-identifier <docdb-cluster-id> \
  --db-cluster-snapshot-identifier "${DRYRUN_ID,,}-docdb-precutover" \
  --region <region> | tee "$EVIDENCE_DIR/docdb-create-snapshot.json"

aws docdb describe-db-cluster-snapshots \
  --db-cluster-snapshot-identifier "${DRYRUN_ID,,}-docdb-precutover" \
  --region <region> | tee "$EVIDENCE_DIR/docdb-snapshot-status.json"
```

Noter aussi les points PITR disponibles (RDS `LatestRestorableTime`, DocumentDB équivalent) :

```bash
aws rds describe-db-instances --db-instance-identifier <rds-instance-id> \
  --query 'DBInstances[0].LatestRestorableTime' --output text \
  | tee "$EVIDENCE_DIR/rds-latest-restorable-time.txt"

aws docdb describe-db-clusters --db-cluster-identifier <docdb-cluster-id> \
  --query 'DBClusters[0].LatestRestorableTime' --output text \
  | tee "$EVIDENCE_DIR/docdb-latest-restorable-time.txt"
```

Preuve à conserver : IDs snapshots, horodatages de création, statut `available`, latest restorable time.

### 5.5 Test de restauration RDS (environnement isolé)

**But** : prouver que le snapshot/PITR est restaurable et que les données sont lisibles. **Jamais** sur l'instance active.

```bash
# Restauration depuis snapshot vers une NOUVELLE instance isolée
aws rds restore-db-instance-from-db-snapshot \
  --db-instance-identifier "${DRYRUN_ID,,}-rds-restore" \
  --db-snapshot-identifier "${DRYRUN_ID,,}-rds-precutover" \
  --db-subnet-group-name <private-db-subnet-group> \
  --vpc-security-group-ids <sg-id-isole> \
  --no-publicly-accessible \
  --region <region> | tee "$EVIDENCE_DIR/rds-restore-request.json"

# Attendre disponibilité
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/rds-restore-start-utc.txt"
aws rds wait db-instance-available --db-instance-identifier "${DRYRUN_ID,,}-rds-restore" --region <region>
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/rds-restore-available-utc.txt"

aws rds describe-db-instances --db-instance-identifier "${DRYRUN_ID,,}-rds-restore" \
  --query 'DBInstances[0].{Status:DBInstanceStatus,Endpoint:Endpoint.Address,Engine:Engine,EngineVersion:EngineVersion,MultiAZ:MultiAZ,StorageEncrypted:StorageEncrypted}' \
  --output json | tee "$EVIDENCE_DIR/rds-restore-describe.json"
```

Validation read-only sur l'instance restaurée (depuis un bastion/runner autorisé, TLS activé) :

```bash
# Ne pas mettre de mot de passe en clair dans l'historique shell.
# Utiliser un secret manager local/session éphémère ou un fichier temporaire protégé.
psql "host=<rds-restore-endpoint> port=5432 dbname=<db> user=<ro_or_dba_user> sslmode=verify-full sslrootcert=<ca-path>" \
  -c "SELECT now() AT TIME ZONE 'utc' AS restored_at_utc;" \
  -c "SELECT count(*) AS tenants FROM tenants;" \
  -c "SELECT count(*) AS users FROM users;" \
  -c "SELECT count(*) AS projects FROM projects;" \
  -c "SELECT count(*) AS outbox FROM outbox;" \
  | tee "$EVIDENCE_DIR/rds-restore-validation.txt"
```

Nettoyage (obligatoire après preuve) : supprimer l'instance restaurée de dry-run selon la politique d'environnement isolé, en conservant les preuves.

### 5.6 Test de restauration DocumentDB (environnement isolé)

```bash
# Restauration vers un NOUVEAU cluster isolé
aws docdb restore-db-cluster-from-snapshot \
  --db-cluster-identifier "${DRYRUN_ID,,}-docdb-restore" \
  --snapshot-identifier "${DRYRUN_ID,,}-docdb-precutover" \
  --engine docdb \
  --db-subnet-group-name <private-docdb-subnet-group> \
  --vpc-security-group-ids <sg-id-isole> \
  --port 27017 \
  --region <region> | tee "$EVIDENCE_DIR/docdb-restore-request.json"

# Créer une instance dans le cluster restauré (requis pour connexion)
aws docdb create-db-instance \
  --db-instance-identifier "${DRYRUN_ID,,}-docdb-restore-0" \
  --db-cluster-identifier "${DRYRUN_ID,,}-docdb-restore" \
  --db-instance-class <db-instance-class> \
  --engine docdb \
  --region <region> | tee "$EVIDENCE_DIR/docdb-restore-instance.json"

date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/docdb-restore-start-utc.txt"
aws docdb wait db-instance-available --db-instance-identifier "${DRYRUN_ID,,}-docdb-restore-0" --region <region>
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/docdb-restore-available-utc.txt"
```

Validation read-only (mongosh, TLS, `retryWrites=false`) :

```bash
# Ne pas exposer l'URI avec credentials dans les logs.
mongosh --tls --tlsCAFile <ca-path> --retryWrites false \
  "mongodb://<user>@<docdb-restore-endpoint>:27017/<db>?replicaSet=rs0&readPreference=secondaryPreferred&retryWrites=false" \
  --eval 'JSON.stringify({utc:new Date().toISOString(), collections:db.getCollectionNames(), auditLogs:db.getCollection("audit_logs").estimatedDocumentCount(), dedup:db.getCollection("search_processed_events").estimatedDocumentCount()})' \
  | tee "$EVIDENCE_DIR/docdb-restore-validation.txt"
```

Nettoyer le cluster/instance de restore après preuve.

### 5.7 Déploiement / migration (cutover applicatif)

Suivre AWS-15 section 4.2, avec horodatage à chaque étape.

```bash
# Marqueur début cutover
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-cutover-start-utc.txt"

# Déployer search (avant ou en parallèle contrôlé selon stratégie)
helm upgrade --install <search-release> infra/helm/search \
  -n <namespace> -f <values-search-dryrun.yaml> \
  --atomic --timeout 10m \
  | tee "$EVIDENCE_DIR/helm-upgrade-search.txt"

# Déployer API (migration hook pre-install/pre-upgrade active par défaut)
# migration.enabled=true => Job hook exécute: node apps/api/scripts/migrate.js run
helm upgrade --install <api-release> infra/helm/api \
  -n <namespace> -f <values-api-dryrun.yaml> \
  --atomic --timeout 10m \
  | tee "$EVIDENCE_DIR/helm-upgrade-api.txt"

# Déployer Web
helm upgrade --install <web-release> infra/helm/web \
  -n <namespace> -f <values-web-dryrun.yaml> \
  --atomic --timeout 10m \
  | tee "$EVIDENCE_DIR/helm-upgrade-web.txt"

date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-cutover-deploy-end-utc.txt"
```

Points de contrôle migration (preuve) :

```bash
kubectl -n <namespace> get jobs,pods -l app.kubernetes.io/component=migration \
  -o wide | tee "$EVIDENCE_DIR/migration-job-status.txt"
kubectl -n <namespace> logs job/<api-release>-migration --tail=-1 \
  | tee "$EVIDENCE_DIR/migration-job-logs.txt"
```

**Stop-the-line** : si la migration échoue, ne pas réactiver les écritures ; passer en section 7 (rollback) et consigner l'échec.

### 5.8 Bascule DNS/ALB (simulée / contrôlée)

Le dry-run ne doit pas impacter la production.

Options sûres (choisir et documenter) :
- **Hostname de dry-run** (`api-dryrun.<domaine>`, `search-dryrun.<domaine>`, `app-dryrun.<domaine>`) pointant vers le nouvel ALB/ingress.
- **Poids DNS faible** (Route 53 weighted) sur un enregistrement de test.
- **Validation locale** via `/etc/hosts` ou `curl --resolve` (preuve de routage sans bascule globale).

```bash
# Exemple de preuve de routage sans DNS public
curl -sS -o /dev/null -w "http_code=%{http_code} time_total=%{time_total}\n" \
  --resolve "api-dryrun.example.test:443:<ALB_IP_OU_ENDPOINT>" \
  "https://api-dryrun.example.test/api/v1/health" \
  | tee "$EVIDENCE_DIR/dns-simulated-api-health.txt"

# Vérification DNS (si enregistrement de dry-run créé)
dig +short api-dryrun.<domaine> | tee "$EVIDENCE_DIR/dig-api-dryrun.txt"
dig +short search-dryrun.<domaine> | tee "$EVIDENCE_DIR/dig-search-dryrun.txt"
```

Preuves : enregistrement créé/modifié (capture console/CLI), TTL, valeur précédente, horodatage de propagation observée, commande de rollback DNS prête.

### 5.9 Réactivation contrôlée et smoke

```bash
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-reactivation-utc.txt"

API_BASE_URL="https://<api-dryrun>" \
SEARCH_BASE_URL="https://<search-dryrun>" \
./scripts/smoke-runtime.sh | tee "$EVIDENCE_DIR/smoke-post-cutover.txt"
```

Vérifications complémentaires (voir AWS-15 section 5) :
- Auth JWT nominal + rejet sans JWT / tenant mismatch.
- RBAC admin plateforme (`/analytics` overview) — non-admin refusé.
- S3 attachments : presign → upload → confirm (head) → download → delete, clé serveur `tenants/<tenantId>/projects/<projectId>/<attachmentId>`.
- SES : envoi test (sandbox/staging, destinataire vérifié), logs sans PII.
- Search : indexation d'une ressource, `GET /search` scoped tenant, reconcile sans boucle d'erreurs.
- BullMQ/outbox : pas d'accumulation anormale, dead-letter stable.

### 5.10 Validation des données (post-cutover)

Répéter les comptages SQL/Mongo sur la cible dry-run (ou instance restaurée selon scénario) et comparer avec la baseline pré-freeze.

```bash
# Marquer la fin de validation
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-validation-end-utc.txt"
```

Critères :
- Comptages cohérents (écart expliqué par les écritures autorisées pendant fenêtre, sinon zéro écart en freeze complet).
- Aucune ligne orpheline évidente (attachments sans projet/tenant attendu, outbox bloquée anormalement).
- Aucune donnée cross-tenant observée dans les spot checks.

## 6. Mesure RPO / RTO

### 6.1 Définitions

- **RPO (Recovery Point Objective)** : perte de données maximale tolérée, mesurée comme l'écart entre le **dernier write applicatif confirmé** et le **point cohérent effectivement récupérable** après restauration.
- **RTO (Recovery Time Objective)** : durée entre l'**instant de décision de restauration/rollback** et l'**instant où le service est redevenu opérationnel** (smoke OK + écritures réactivées selon périmètre).

> Ne pas confondre RPO/RTO "objectif cible" (à définir par l'équipe) et "mesuré" (résultat réel du dry-run). **Un RPO mesuré n'est pas 0 par défaut** : il doit être prouvé par les horodatages.

### 6.2 Points de mesure (horodatages UTC à capturer)

| ID | Point de mesure | Source de preuve |
|---|---|---|
| M1 | `T_last_write_confirmed_utc` | dernier write applicatif confirmé / logs / horloge métier |
| M2 | `T_freeze_start_utc` | commande freeze / changement ingress |
| M3 | `T_freeze_effective_utc` | plus aucune écriture observée |
| M4 | `T_snapshot_rds_request_utc` | `create-db-snapshot` response |
| M5 | `T_snapshot_rds_available_utc` | `describe-db-snapshots` status `available` |
| M6 | `T_snapshot_docdb_request_utc` | `create-db-cluster-snapshot` response |
| M7 | `T_snapshot_docdb_available_utc` | describe snapshot `available` |
| M8 | `T_rds_latest_restorable_time` | RDS `LatestRestorableTime` |
| M9 | `T_docdb_latest_restorable_time` | DocDB `LatestRestorableTime` |
| M10 | `T_restore_rds_start_utc` | commande restore |
| M11 | `T_restore_rds_available_utc` | waiter/describe available |
| M12 | `T_restore_docdb_start_utc` | commande restore |
| M13 | `T_restore_docdb_available_utc` | waiter + instance available |
| M14 | `T_cutover_start_utc` | début déploiement/migration |
| M15 | `T_migration_end_utc` | fin job migration (logs/Job succeeded) |
| M16 | `T_service_ready_utc` | pods ready / health 200 |
| M17 | `T_smoke_ok_utc` | `scripts/smoke-runtime.sh` OK |
| M18 | `T_rollback_decision_utc` | décision owner rollback |
| M19 | `T_rollback_traffic_done_utc` | DNS/ALB revenu / service ancien rétabli |
| M20 | `T_rollback_smoke_ok_utc` | smoke OK après rollback |

### 6.3 Formules de calcul

- **RPO (générique, snapshot ou PITR)** = `max(0, T_last_write_confirmed_utc - T_restore_consistent_point_utc)`.
  - `T_restore_consistent_point_utc` = point de cohérence réellement récupérable selon la méthode : **snapshot consistent point** (instant cohérent du snapshot, à relever dans les métadonnées/horodatage de création du snapshot) **ou** `LatestRestorableTime` / point PITR restauré.
  - **Snapshot complet post-freeze** : viser `~0` **uniquement** si la preuve montre `T_last_write_confirmed_utc <= T_snapshot_consistent_point_utc` (freeze effectif avant le point cohérent). Sinon, mesurer l'écart réel — ne pas inventer ni arrondir à 0.
  - **Restauration PITR** (forme équivalente) : `RPO = max(0, T_last_write_confirmed_utc - T_pitr_restored_point_utc)` ; borne supérieure pratique (point récupérable le plus récent) : `max(0, T_incident_simulé_utc - LatestRestorableTime)`.
- **RPO RDS** : appliquer la formule générique avec le point cohérent RDS (`SnapshotCreateTime`/consistent point du snapshot, ou `LatestRestorableTime`/PITR).
- **RPO DocumentDB** : même logique avec le point cohérent DocumentDB (snapshot cluster ou `LatestRestorableTime`/PITR).
- **RTO restauration RDS** = `T_restore_rds_available_utc - T_restore_rds_start_utc` (+ temps validation si inclus dans le critère de service).
- **RTO restauration DocumentDB** = `T_restore_docdb_available_utc - T_restore_docdb_start_utc`.
- **RTO cutover applicatif** = `T_smoke_ok_utc - T_cutover_start_utc`.
- **RTO rollback applicatif** = `T_rollback_smoke_ok_utc - T_rollback_decision_utc`.

> Les formules doivent être appliquées aux mesures réelles. Un résultat négatif ou incohérent indique une horloge mal capturée : corriger le protocole, ne pas "arrondir". Un RPO de 0 sans preuve d'ordonnancement (write confirmé <= point cohérent) est invalide.

### 6.4 Table de collecte (à remplir pendant le dry-run)

| Métrique | Objectif cible (défini par l'équipe) | Mesuré (dry-run) | Preuve (fichier/ID) | Verdict |
|---|---|---:|---|---|
| RPO RDS (snapshot) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| RPO RDS (PITR) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| RPO DocumentDB (snapshot) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| RPO DocumentDB (PITR) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| RTO restauration RDS (instance disponible) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| RTO restauration DocumentDB (cluster+instance dispo) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| RTO cutover applicatif (deploy+migration+smoke) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| RTO rollback applicatif (décision -> smoke OK) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| RTO rollback DNS/ALB (propagation effective) | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |
| Durée job migration | `<à définir>` | `<à remplir>` | `<à remplir>` | PASS/FAIL |

### 6.5 Seuils / objectifs

Les seuils **ne sont pas inventés** ici. Avant le dry-run, l'équipe doit renseigner :
- RPO max accepté (données métier) : `<à définir>`.
- RTO max accepté (service indisponible) : `<à définir>`.
- Fenêtre de freeze max acceptée : `<à définir>`.
- Temps max de rollback avant escalade : `<à définir>`.

Le dry-run est **PASS** uniquement si les mesures sont collectées, les preuves sont présentes, et les valeurs mesurées sont <= aux objectifs définis.

## 7. Rollback (exercice obligatoire)

### 7.1 Critères de déclenchement (repris AWS-15 + timings)

Déclencher le rollback si l'un des critères est atteint :

| Critère | Seuil/condition | Mesure | Action |
|---|---|---|---|
| Migration échouée | Job Helm migration en échec / timeout / non idempotent | `kubectl get job`, logs, horodatage | Stop-the-line, rollback Helm, pas de réactivation écritures |
| Healthcheck KO | `/api/v1/health` non 200 continu > `<à définir>` min | smoke + logs | Rollback app/traffic |
| 5xx excessif | > 2% sur 5 min (ou SLO équipe) | métriques/ALB/CloudWatch | Rollback traffic/app |
| Latence p95 | > `<à définir>` pendant `<à définir>` min | métriques | Rollback ou mitigation |
| Intégrité données | mismatch comptages/checksums non expliqué | SQL/Mongo counts | Freeze + rollback/restore selon décision |
| Outbox/BullMQ | backlog en croissance continue > `<à définir>` min, dead-letter en hausse | SQL outbox + métriques queue | Stop workers, analyse, rollback si impact |
| Auth/isolation tenant | 401/403 massifs anormaux ou suspicion cross-tenant | logs + smoke tenant | **Rollback immédiat + incident sécurité** |
| Secret exposé | toute fuite suspectée | revue logs/artifacts | Stop-the-line, rotation, incident |
| Restauration DB non prouvée | snapshot/restore échoue | AWS CLI/describe | No-Go production, corriger avant nouveau dry-run |

### 7.2 Rollback applicatif (Helm/traffic)

```bash
date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-rollback-decision-utc.txt"

# Identifier les révisions
helm -n <namespace> history <api-release> | tee "$EVIDENCE_DIR/helm-history-api.txt"
helm -n <namespace> history <search-release> | tee "$EVIDENCE_DIR/helm-history-search.txt"
helm -n <namespace> history <web-release> | tee "$EVIDENCE_DIR/helm-history-web.txt"

# Rollback vers la révision connue bonne
helm -n <namespace> rollback <api-release> <revision> --wait --timeout 10m | tee "$EVIDENCE_DIR/helm-rollback-api.txt"
helm -n <namespace> rollback <search-release> <revision> --wait --timeout 10m | tee "$EVIDENCE_DIR/helm-rollback-search.txt"
helm -n <namespace> rollback <web-release> <revision> --wait --timeout 10m | tee "$EVIDENCE_DIR/helm-rollback-web.txt"

date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-rollback-traffic-done-utc.txt"

API_BASE_URL="https://<api-dryrun>" \
SEARCH_BASE_URL="https://<search-dryrun>" \
./scripts/smoke-runtime.sh | tee "$EVIDENCE_DIR/smoke-post-rollback.txt"

date -u +"%Y-%m-%dT%H:%M:%SZ" | tee "$EVIDENCE_DIR/T-rollback-smoke-ok-utc.txt"
```

### 7.3 Rollback données (exception, contrôlé)

- **Préférer le forward-fix** pour les erreurs applicatives après migration réussie.
- **Restore DB** uniquement si corruption/intégrité compromise et RPO accepté.
- La restauration RDS/DocumentDB crée généralement une **nouvelle instance/cluster** (endpoint différent) : prévoir mise à jour des secrets/endpoints (`POSTGRES_HOST`, `MONGO_URI`/host), redéploiement Helm, et revalidation.
- Ne jamais restaurer par-dessus une instance active sans gel complet et décision formelle.
- OpenSearch : index reconstruisible via source de vérité (outbox/events/Postgres) + `search-worker`/reindex (`POST /search/reindex`) — pas un rollback de base de vérité.

### 7.4 Preuve de réversibilité

Le dry-run doit produire au minimum :
- une capture `helm history` avant/après ;
- une capture du rollback effectif (commandes + horodatages) ;
- un smoke post-rollback OK ;
- la confirmation que la version/sha déployée est revenue à la référence précédente ;
- la décision documentée (rollback effectué / non nécessaire / simulé).

## 8. Checklist de preuves à collecter

À archiver dans `$EVIDENCE_DIR/` (ou coffre d'évidence interne) sans secrets.

- [ ] `manifest.txt` du script `scripts/aws-cutover-evidence.sh`.
- [ ] SHA Git, branche, statut worktree (propre ou diff justifié).
- [ ] Versions outils (`aws`, `kubectl`, `helm`, `terraform`, `docker` si utile).
- [ ] Identité AWS STS (compte/role, sans credentials).
- [ ] Tags images ECR/digests + SBOMs référencés.
- [ ] `terraform plan` : **ne pas archiver le plan brut en emplacement public** (sensible par défaut). Conserver `tfplan.binary`/`terraform-plan.txt` uniquement en coffre restreint, ou à défaut un résumé rédigé + `sha256sum` + horodatage UTC.
- [ ] `helm lint` + historique releases.
- [ ] Snapshots RDS/DocumentDB (IDs, statuts, horodatages, latest restorable time).
- [ ] Preuve restauration RDS (requête, waiter, describe, validation SQL read-only).
- [ ] Preuve restauration DocumentDB (requête, waiter, describe, validation mongosh read-only).
- [ ] Logs job migration (`<release>-migration`) et statut final.
- [ ] Horodatages M1..M20 (table RPO/RTO remplie).
- [ ] Smoke baseline/post-cutover/post-rollback (`scripts/smoke-runtime.sh`).
- [ ] Captures health/metrics (headers/codes, pas de données sensibles).
- [ ] Comptages DB/Mongo avant/après + décision sur écarts.
- [ ] Preuve bascule DNS/ALB simulée (dig/curl --resolve/console) + TTL.
- [ ] Preuve rollback Helm/traffic + smoke OK.
- [ ] Captures observabilité (alarmes, logs corrélés, absence PII/secrets).
- [ ] Verdict final signé (Go/No-Go, RPO/RTO PASS/FAIL, actions).

## 9. Pièges / caveats

- **Pas de dual-write DB** : PostgreSQL et DocumentDB ne sont pas synchronisés par double écriture. Toute divergence se traite par freeze/snapshot/restore/forward-fix.
- **Restore dans un env isolé** : une restauration crée une nouvelle cible ; ne pas pointer la prod dessus sans décision formelle.
- **RDS/DocumentDB endpoints changent** après restore : mise à jour secrets/endpoints/config nécessaire.
- **DocumentDB != Mongo** : garder `MONGO_RETRY_WRITES=false`, TLS, CA bundle (`MONGO_TLS_CA_PATH`), `replicaSet=rs0`.
- **Migrations** : `node apps/api/scripts/migrate.js run` est idempotent (TypeORM), mais une migration destructive reste irréversible sans restore/forward-fix. Tester sur snapshot récent.
- **`migration.enabled=true`** (Helm API) : le hook pre-install/pre-upgrade peut bloquer le rollout ; c'est voulu (stop-the-line).
- **OpenSearch** n'est pas une source de vérité : privilégier reindex/reconcile. Snapshot utile mais la reconstruction depuis Postgres/outbox est la voie nominale.
- **BullMQ/Redis** : files éphémères ; ne pas compter sur une migration de jobs en vol. Drainer/stopper proprement avant freeze.
- **S3** : copie one-shot + vérification checksum/inventaire ; pas de dual-write applicatif.
- **SES** : sandbox = destinataires vérifiés uniquement ; ne pas déclencher d'envoi réel en dry-run sans destinataires de test.
- **DNS TTL** : un rollback DNS n'est pas instantané ; prévoir TTL bas avant fenêtre et mesurer la propagation.
- **Horloges** : utiliser UTC partout (`date -u`), une seule source de temps de référence.
- **Secrets** : ne jamais coller de sortie contenant `MONGO_URI`, `POSTGRES_PASSWORD`, `JWT_SECRET`, `OAUTH_*`, `REDIS_PASSWORD`, tokens SES/AWS. Préférer des captures filtrées.
- **Plans Terraform sensibles** : `terraform plan` / `tfplan.binary` / `terraform-plan.txt` peuvent contenir des valeurs/IDs/ARNs (sensibles par défaut). Coffre restreint uniquement, pas d'upload CI public/artifact public ; préférer un résumé rédigé + hash/horodatage, ne jamais joindre un plan brut non assaini.
- **Émulateur AWS** : interdit en prod/staging (guards `aws-config`/`assertAwsConfigSafeInStrictEnv` API+search). Ne jamais positionner `AWS_USE_EMULATOR=true` ni `AWS_ENDPOINT_URL` en cible stricte.
- **`THROTTLE_ENABLED=false`** interdit en prod/staging (fail-fast).
- **IRSA/OIDC** : pas de clés statiques ; vérifier les annotations de service account (`eks.amazonaws.com/role-arn`) et les policies minimales.
- **Coût** : les instances/clusters restaurés pour dry-run doivent être tagués, datés et supprimés après preuve.

## 10. Références repo (réelles)

- Runbook cutover/rollback : `.opencode/docs/aws-15-cutover-runbook.md`
- Kit dry-run (ce document) : `.opencode/docs/aws-16-cutover-dry-run.md`
- Script de collecte de preuves : `scripts/aws-cutover-evidence.sh`
- Smoke runtime read-only : `scripts/smoke-runtime.sh`
- CI/CD : `.gitlab-ci.yml`
- Migration API : `apps/api/scripts/migrate.js` (commande `run`), hook Helm `infra/helm/api/templates/migration-job.yaml`
- Validation env API : `apps/api/src/config/env.validation.ts`, `apps/api/src/config/aws-config.ts`, `apps/api/src/config/aws-guard.ts`, `apps/api/src/config/email-config.guard.ts`, `apps/api/src/config/throttle-guard.ts`
- Validation env search : `apps/search/src/config/search-config.ts`, `apps/search/src/config/aws-guard.ts`, `apps/search/src/config/throttle-guard.ts`
- Charts Helm : `infra/helm/api/values.yaml`, `infra/helm/search/values.yaml`, `infra/helm/web/values.yaml`
- Terraform : `infra/terraform/rds.tf`, `infra/terraform/documentdb.tf`, `infra/terraform/elasticache.tf`, `infra/terraform/opensearch.tf`, `infra/terraform/s3.tf`, `infra/terraform/irsa.tf`, `infra/terraform/ci-oidc.tf`, `infra/terraform/backend.tf`, `infra/terraform/outputs.tf`, `infra/terraform/observability.tf`
- Audit migration : `.opencode/docs/aws-migration-audit.md`
- Observabilité : `.opencode/docs/aws-12-observability-runbook.md`
- Émulateur local (dev/test uniquement) : `.opencode/docs/aws-14-emulator-runbook.md`, `scripts/aws-emulator-env.sh`

## 11. Critère de sortie AWS-16

AWS-16 est considérée **livrable** quand le kit est prêt (ce document + script). Elle est considérée **exécutée** seulement après un dry-run réel consigné avec :
- table RPO/RTO remplie avec mesures réelles,
- preuves de snapshots + restauration RDS/DocumentDB,
- preuve de migration/smoke,
- preuve de bascule DNS/ALB simulée ou contrôlée,
- preuve de rollback (ou exercice rollback) avec timings,
- verdict signé et écarts/action items.
