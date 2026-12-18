# AWS-15 — Runbook de cutover, rollback et décommissionnement (PROD)

## 1. Objectif / portée

- **Objectif** : basculer la plateforme SaaS multi-tenant vers l'infrastructure AWS cible (prod), avec validation, rollback maîtrisé, puis décommissionnement des services stateful locaux **en production uniquement**.
- **Portée** : environnement **production** (et prérequis validés en staging). **Le développement local reste inchangé** (Docker Compose + `aws-emulator`).
- **Principe de sécurité** : aucun secret/ID réel dans ce runbook. Les valeurs sensibles vivent dans **AWS Secrets Manager** (montées via Secrets Store CSI) / variables CI protégées. Aucune clé AWS statique.
- **Décision d’architecture (rappel AWS-6)** : **BullMQ reste sur Redis/ElastiCache**. **SQS/SNS non utilisé / N/A** (pas de double-run BullMQ↔SQS).

### Cibles AWS (état repo/audit)

| Domaine | Cible AWS | Notes repo |
|---|---|---|
| API / Web / Search | EKS + ALB (Ingress), images ECR | Charts `infra/helm/api`, `infra/helm/search` (web déployé séparément), CI `.gitlab-ci.yml` build ECR |
| PostgreSQL | RDS PostgreSQL | TLS/pool `POSTGRES_SSL*` ; migration Helm job `node apps/api/scripts/migrate.js run` (idempotent) |
| MongoDB | DocumentDB | TLS/CA `MONGO_TLS*`, `MONGO_RETRY_WRITES=false` |
| Redis / files | ElastiCache Redis (BullMQ) | TLS/AUTH `REDIS_*` / `rediss://` ; files `audit/email/events/billing/n8n/outbox` (API) + `search/search.reconcile` (search) |
| Recherche | OpenSearch (AWS) | `ELASTICSEARCH_*` ; indexeur search séparé ; FGAC/least privilege |
| Objets | S3 | Port `ObjectStorage`, clés `tenants/<tenantId>/projects/<projectId>/...` (serveur) |
| Email | SES | `EMAIL_PROVIDER=ses` strict prod/staging |
| Secrets | Secrets Manager + IRSA + CSI | `infra/terraform/irsa.tf`, `secretsStore` Helm |
| Observabilité | CloudWatch (cible prod) + Prometheus `/api/v1/metrics` | `CLOUDWATCH_EMF_ENABLED` opt-in ; Prom/Grafana local uniquement |
| CI/CD | GitLab OIDC → STS | Pas de clés AWS statiques (`.gitlab-ci.yml`) |

## 2. Préconditions / Go-No-Go (gate)

**Go uniquement si toutes les cases sont cochées.** Responsable : owner de release + on-call.

- [ ] **Dépendances livrées** : AWS-0..AWS-14 validés (audit, TF, RDS/DocDB/ElastiCache/OpenSearch/S3/SES/IRSA/CI/observabilité/emulator).
- [ ] **Terraform** : `terraform fmt -check` / `validate` / `plan` relus (pas de destroy surprise) ; state S3 chiffré + lock DynamoDB (`infra/terraform/backend.tf`).
- [ ] **Helm** : `helm lint` + `helm template` OK pour `infra/helm/api` et `infra/helm/search` (values prod/staging préparées, sans secrets en clair).
- [ ] **Images** : images API/Web/Search construites par CI (main) et poussées sur ECR (`ECR_REPOSITORY_*`) ; tags/SHAs immuables identifiés.
- [ ] **Secrets** : secrets présents dans Secrets Manager (DB, Mongo, JWT, OAuth, Stripe/N8N si utilisés, SES from, OpenSearch app, Redis AUTH) ; mapping CSI (`secretKeys`/`secretObjects`) cohérent ; IRSA prêt.
- [ ] **Réseau/DNS/TLS** : DNS/ALB/ACM prêts ; `TRUST_PROXY` aligné sur la topologie réelle (ALB = 1 saut) ; certificats valides.
- [ ] **Sauvegardes** : snapshots/backups activés et vérifiés (RDS PITR/snapshot, DocumentDB snapshot/PITR, OpenSearch snapshot). RPO/RTO documentés (voir AWS-16).
- [ ] **Sécurité config** : `AWS_USE_EMULATOR` absent/false et `AWS_ENDPOINT_URL` vide en prod/staging (fail-fast) ; `THROTTLE_ENABLED` non désactivé ; `EMAIL_PROVIDER=ses` + `SES_FROM` renseigné.
- [ ] **Fenêtre & rôles** : fenêtre de changement confirmée, owner de rollback nommé, on-call dispo, canal d’incident ouvert.
- [ ] **Plan de données** : stratégie de migration/sync validée (section 4) ; pas de dual-write DB.

**No-Go** si : plan TF destructif non maîtrisé, backup non vérifié, secrets manquants, image non traçable, émulateur/endpoint custom détecté en cible strict env, ou absence d’owner rollback.

## 3. Feature flags / config toggles (réels)

| Flag / variable | Défaut (code) | Valeur PROD (cutover) | Valeur rollback / secours | Notes |
|---|---:|---:|---:|---|
| `EMAIL_PROVIDER` | `ses`/fallback dev selon config (`emailConfig`) | `ses` (obligatoire prod/staging) | `ses` (garder) ; en dev/test seulement `smtp`/`logger` | Fail-fast prod/staging si absent/!=`ses` ou `SES_FROM` vide (`env.validation`/`email-config.guard`). |
| `SES_FROM` | vide | adresse SES vérifiée (non sensible ici) | idem | Obligatoire avec `ses`. |
| `WORKERS_ENABLED` | `true` | `true` (API consomme audit/email) **ou** `false` si worker dédié déployé | basculer `true` sur API pour reprendre la conso locale ; ou `false` si process worker sain | `false` = consommation audit/email déplacée vers `npm run start:worker` (`WorkerModule`). Choisir un seul mode. |
| `CLOUDWATCH_EMF_ENABLED` | `false` | `true` (si agent/collecte CloudWatch prête) sinon `false` | `false` | Émission EMF opt-in (`monitoring/cloudwatch-emf.metrics-collector.ts`). `/api/v1/metrics` Prometheus reste actif. |
| `THROTTLE_ENABLED` | `true` | `true` | **interdit `false` en prod/staging** (fail-fast bootstrap) | Kill-switch dev/test uniquement. |
| `TRUST_PROXY` | vide | `1` (ALB, à confirmer) | valeur reflétant la topologie réelle | Mauvaise valeur = spoofing XFF / bypass rate-limit. |
| `AWS_USE_EMULATOR` | `false` | `false` / unset | `false` | **Interdit `true` en prod/staging** (fail-fast). Dev/test uniquement. |
| `AWS_ENDPOINT_URL` | vide | vide | vide | **Interdit en prod/staging** (fail-fast). HTTPS only. |
| `POSTGRES_SSL` | `false` | `true` (RDS) | `true` | CA via `POSTGRES_SSL_CA_PATH` si requis. |
| `MONGO_TLS` | `false` | `true` (DocumentDB) | `true` | `MONGO_RETRY_WRITES=false`, `MONGO_REPLICA_SET=rs0`, CA `MONGO_TLS_CA_PATH`. |
| `MONGO_RETRY_WRITES` | `false` | `false` | `false` | DocumentDB ne supporte pas `true`. |
| `REDIS_TLS` | `false` | `true` (ElastiCache) | `true` | `rediss://`, AUTH token, CA `REDIS_TLS_CA_PATH`. |
| `SEARCH_*` / `ELASTICSEARCH_*` | locaux | endpoint OpenSearch + user app least-privilege + TLS | désactiver exposition search / revenir au dernier index sain ; ne pas pointer sur ES local | `ELASTICSEARCH_TLS_CA_PATH` monté ; `search_reader` RO Postgres. |
| `PROMETHEUS_ENABLED` | `true` | `true` (ou selon choix) | `true` | Contrat metrics conservé. |

## 4. Stratégie de cutover (étagée)

> **Réaliste & sûre** : pas de dual-write DB. Préférence à une bascule contrôlée avec gel court des écritures, migration idempotente, validation, puis bascule DNS/ALB. Garder l’ancien stack en lecture seule pendant la fenêtre de rollback (tant que non décommissionné).

### 4.1 Pré-cutover (T-24h à T-1h)
- [ ] Confirmer Go/No-Go (section 2) ; geler les changements de schéma non liés.
- [ ] Exécuter/relire `terraform plan` (prod) ; aucun changement IAM/SG destructif non prévu.
- [ ] Vérifier images ECR (digest/SHA) = artefacts CI main.
- [ ] Vérifier secrets SM + CSI (staging/prod selon flux) ; **ne pas afficher les valeurs**.
- [ ] Préparer les valeurs Helm prod (endpoints RDS/DocDB/ElastiCache/OpenSearch/S3, `EMAIL_PROVIDER=ses`, TLS activé, `TRUST_PROXY`, CORS/web URL).
- [ ] Dry-run migration sur environnement de préprod/staging avec snapshot récent.

### 4.2 Fenêtre de changement (cutover)
- [ ] **Freeze écritures** : activer le mode maintenance (ingress/app) ou bloquer les mutations au niveau ALB/WAF/feature interne ; annoncer la fenêtre.
- [ ] **Backup/snapshot pré-bascule** (preuve) : déclencher/confirmers snapshots RDS + DocumentDB + snapshot OpenSearch (indices) ; noter IDs/horodatages.
- [ ] **Validation pré-migration données** (si migration de données) : exporter métriques de référence (counts par table tenant-scopée, checksums applicatifs, nombre de documents) ; **pas de dual-write**.
- [ ] **Déployer infra (Terraform apply)** : uniquement le plan approuvé. Vérifier outputs (endpoints, ARNs secrets, rôles IRSA).
- [ ] **Déployer charts Helm** (API/search/web) :
  - [ ] `search` : déployer `search-api` + `search-worker` (image commune, command worker) ; HPA selon values.
  - [ ] `api` : déployer avec `migration.enabled=true` → Job hook pre-install/pre-upgrade exécute `node apps/api/scripts/migrate.js run` (idempotent). **Si migration échoue : stop-the-line (section 6).**
  - [ ] `web` : déployer BFF/config API URL.
- [ ] **Secrets/IRSA** : confirmer pods utilisent SA annoté IRSA ; CSI monte les secrets ; aucun env secret en clair.
- [ ] **Workers/BullMQ** : confirmer `WORKERS_ENABLED` cohérent (API ou worker dédié, pas les deux en double consommation non voulue) ; outbox relay actif ; files BullMQ sur ElastiCache (`rediss://`).
- [ ] **Bascule DNS/ALB** : pointer le trafic vers le nouvel ingress/ALB ; conserver l’ancien stack **lecture seule** (pas d’écritures) pendant la fenêtre de rollback.
- [ ] **Réactiver les écritures** (fin maintenance) après smoke tests OK.

### 4.3 Stratégie « double-run / validation » (réaliste)

| Composant | Stratégie | Limites / honnêteté |
|---|---|---|
| PostgreSQL (RDS) | **Pas de dual-write.** Freeze écritures → snapshot → migration idempotente → validation counts/checksums/smoke → cutover. Ancien en read-only pour comparaison pendant fenêtre. | Dual-write distribué = risque d’incohérence ; non retenu. Rollback après migration = forward-fix préféré. |
| DocumentDB | **Pas de dual-write.** Snapshot + migration de données/outillage si applicable + validation comptages/échantillons. | DocumentDB != Mongo local sur tous les comportements ; valider `retryWrites=false`, TLS, index. |
| OpenSearch | **Réindex/reconciliation** depuis la source de vérité (Postgres/outbox/events) via `search-worker`/reindex (`POST /search/reindex`, job reconcile). Shadow validation : comparer résultats de requêtes sur ancien (si dispo) vs nouveau. | L’index peut être reconstruit ; pas une source de vérité. Délai de rattrapage possible. |
| BullMQ/Redis | Nouveau Redis ElastiCache vide acceptable (files éphémères) ; drain ancien avant freeze ou accepter rejeu contrôlé. | Jobs en vol non migrés automatiquement ; planifier drain/arrêt propre. |
| S3 | Copier/synchroniser objets si migration de bucket ; vérifier clés tenant-scopées et checksums. | Pas de dual-write applicatif ; privilégier copie one-shot + vérification. |
| SES | Valider en staging sandbox puis prod identité vérifiée ; pas de double envoi. | Sandbox SES = destinataires vérifiés uniquement. |

## 5. Smoke / validation checklist

Exécuter depuis un poste/réseau autorisé (pas de secrets en ligne de commande). Conserver les preuves (horodatage, sortie, commit SHA/image digest).

### 5.1 Automatisé (lecture seule)
- [ ] `API_BASE_URL=https://<api-prod> SEARCH_BASE_URL=https://<search-prod> ./scripts/smoke-runtime.sh` (vérifie `GET /api/v1/health` 200 et `GET /api/v1/metrics` 200). 
  - Note : le script est volontairement minimal (read-only). Il ne remplace pas les checks métier.

### 5.2 Santé / plateforme
- [ ] `GET /api/v1/health` = 200 (API). 
- [ ] `GET /api/v1/metrics` (API) expose les métriques (Prometheus) ; pas de 5xx.
- [ ] `GET /api/v1/metrics` (search) = 200.
- [ ] Pods K8s `Ready` (api, search-api, search-worker, web) ; pas de CrashLoop.

### 5.3 Auth / tenant isolation (spot checks)
- [ ] Auth JWT : login/refresh flow nominal (token court, refresh rotation) ; requête sans JWT → 401.
- [ ] `TenantGuard` : requête avec `x-tenant-id` ne correspondant pas au JWT → refus (403/erreur attendue). 
- [ ] Spot check données : un utilisateur tenant A ne voit aucune ressource tenant B (projects/users/attachments). 
- [ ] RBAC : endpoint plateforme `/analytics` overview réservé admin plateforme (`PLATFORM_ADMIN_EMAILS`) → non-admin refusé.

### 5.4 Données / métier
- [ ] Comptages de référence post-migration cohérents (tenants/users/projects/invoices/subscriptions/workflows) vs pré-freeze.
- [ ] Outbox : pas d’accumulation anormale `pending/dead-letter` ; relay traite.
- [ ] BullMQ workers : jobs `audit/email` (et files concernées) consommés ; backlog stable.

### 5.5 S3 attachments (flux presigné)
- [ ] Créer une PJ projet (PENDING) → URL présignée retournée (TTL court) ; upload via presign OK.
- [ ] Confirm → `head` + passage `ACTIVE` idempotent ; download presigné OK.
- [ ] Clé objet serveur sous `tenants/<tenantId>/projects/<projectId>/<attachmentId>` (jamais exposée en réponse publique).
- [ ] Delete S3+DB OK ; pas d’accès cross-tenant.

### 5.6 Email SES
- [ ] En staging (sandbox SES) : envoi test vers destinataire vérifié ; statut accepté ; logs sans PII.
- [ ] En prod : identité `SES_FROM` vérifiée ; erreur SES observable/typée (pas de secret).

### 5.7 Search
- [ ] Indexation : créer/modifier une ressource → événement outbox → search worker indexe.
- [ ] `GET /search` (avec JWT + tenant) retourne uniquement les documents du tenant (filtre `term tenantId`).
- [ ] `POST /search/reindex` (si exposé/autorisé) fonctionne sur périmètre contrôlé.
- [ ] Reconcile job `search.reconcile` planifié (pas de boucle d’erreurs).

### 5.8 Observabilité
- [ ] Logs structurés (Pino) avec correlation id ; pas de secrets/PII.
- [ ] Métriques CloudWatch EMF présentes si `CLOUDWATCH_EMF_ENABLED=true` (namespace configuré) ; alarmes OK.
- [ ] Erreurs 5xx / latence p95 / profondeur de file BullMQ sous seuils.

## 6. Plan de rollback

### 6.1 Critères de décision (mesurables) — déclencher rollback

- [ ] **Migration** : job Helm migration en échec / non idempotent / schéma incompatible.
- [ ] **Disponibilité** : 5xx > 2% sur 5 min (ou seuil SLO) sur API, ou healthcheck en échec continu.
- [ ] **Intégrité données** : mismatch de comptages/checksums post-cutover, écritures cross-tenant suspectées, corruption confirmée.
- [ ] **Files** : backlog BullMQ en croissance continue (outbox non drainé, dead-letter en hausse) avec impact métier.
- [ ] **Auth** : taux d’échecs auth anormal (401/403 massifs) ou fuite d’isolation tenant.
- [ ] **Email/critique** : échec SES bloquant un flux critique sans contournement.

### 6.2 Conditions « stop-the-line » (immédiat)

- [ ] Suspicion d’accès cross-tenant / fuite de données.
- [ ] Secret exposé (log, image, CI, repo, endpoint public).
- [ ] Migration partielle avec intégrité incertaine.
- [ ] `AWS_USE_EMULATOR`/endpoint custom actif en prod/staging, ou TLS désactivé sur DB managée.

### 6.3 Étapes de rollback (application/config)

1. [ ] **Geler les écritures** (maintenance) pour éviter divergence.
2. [ ] **Rollback trafic** : revenir DNS/ALB vers l’ancien stack (resté read-only pendant la fenêtre) ou précédent release Helm.
3. [ ] **Rollback Helm** : `helm rollback <release> <revision>` (API/search/web) vers images précédentes connues bonnes.
4. [ ] **Config/flags** : remettre les valeurs précédentes (`WORKERS_ENABLED`, `CLOUDWATCH_EMF_ENABLED`, endpoints). Ne jamais activer l’émulateur en prod/staging.
5. [ ] **Workers** : si worker dédié instable, repasser `WORKERS_ENABLED=true` sur API (mode validé) ; arrêter le worker dédié.
6. [ ] **Vérifier** santé + smoke (section 5.1/5.2) sur la cible rollback.
7. [ ] **Communication** : incident, statut, prochaine action (forward-fix ou restore).

### 6.4 Base de données — caveats

- [ ] **Préférer le forward-fix** après migration réussie mais bug applicatif.
- [ ] **Rollback DB uniquement** si snapshot/restore validé et perte de données acceptée (RPO). La restauration RDS/DocumentDB peut créer une nouvelle instance/endpoint → mise à jour secrets/endpoints Helm.
- [ ] **Point-in-time** : RDS PITR / DocumentDB snapshot selon capacité ; OpenSearch index reconstruit depuis la source.
- [ ] **Ne pas réécrire l’historique** : pas de reset manuel hors procédure ; migrations TypeORM idempotentes.
- [ ] **Référence** : procédure de dry-run/restore détaillée = **AWS-16** (runbook backup/restore). Capturer les preuves pour AWS-16 (section 9).

## 7. Décommissionnement (PROD uniquement, après soak)

> À exécuter **uniquement après** une période de soak stable (ex. 7–14 jours) et validation métier. **Ne pas toucher au docker-compose local de dev.**

### 7.1 Services stateful locaux (prod runtime) — retirer
- [ ] Confirmer qu’aucun runtime prod n’utilise : `postgres` (docker), `mongo`, `redis`, `elasticsearch`, `prometheus`/`grafana` locaux (définis dans `docker-compose.yml` pour dev).
- [ ] Retirer/éteindre les anciens hôtes/compose/stacks prod legacy (pas le `docker-compose.yml` du repo).
- [ ] Désactiver les endpoints/SG/pare-feu pointant vers l’ancien stateful.
- [ ] Supprimer les volumes/données locales prod **uniquement après** double confirmation de backups AWS vérifiés.

### 7.2 Accès / secrets / réseau
- [ ] Révoquer anciens credentials DB/Redis/users non utilisés (rotation post-cutover).
- [ ] Supprimer règles Security Group obsolètes (ancien DB/ES local, ports exposés). Principe du moindre privilège.
- [ ] Supprimer buckets/objets temporaires de migration uniquement après vérification checksum/inventaire.
- [ ] S’assurer que `AWS_USE_EMULATOR` / `AWS_ENDPOINT_URL` ne sont définis nulle part en prod/staging (ConfigMap/Secret/CI).
- [ ] Confirmer aucun secret en clair dans manifests Helm/variables CI/logs.

### 7.3 Conserver (dev/local)
- [ ] **Conserver** `docker-compose.yml` pour le développement local.
- [ ] **Conserver** `scripts/aws-emulator-env.sh` et bootstrap/smoke emulator pour dev/test (émulateur interdit prod/staging par guard).
- [ ] Prometheus/Grafana locaux restent des outils dev uniquement.

## 8. Audit final — isolation multi-tenant & secrets (checklist)

### 8.1 Isolation multi-tenant
- [ ] **Guards API** : routes protégées par `JwtAuthGuard` + `TenantGuard` ; RBAC (`RolesGuard`) explicite sur endpoints sensibles (ex. attachments delete owner/admin).
- [ ] **JWT/tenant** : `tenantId` issu du JWT ; `TenantGuard`/`assertTenantAccess` rejette les mismatchs (pas de confiance au header seul).
- [ ] **Repositories** : tous les accès filtrent par `tenantId` (ex. `where: { id, tenantId }` / findById tenant-scopé) ; écritures optimistes incluent `tenantId`.
- [ ] **Search** : requêtes ES/OpenSearch imposent `term: { tenantId }` ; indexeur n’écrit pas via trafic HTTP user.
- [ ] **S3** : clés construites serveur `tenants/<tenantId>/projects/<projectId>/<attachmentId>` ; rejet fail-closed hors scope (`core/domain/object-storage-key.ts`).
- [ ] **BullMQ/outbox** : événements portent `tenantId` ; pas de mélange cross-tenant dans les payloads.
- [ ] **Logs** : PII masquée (Pino/redaction) ; correlation id sans donnée sensible.

### 8.2 Secrets & accès
- [ ] **Git** : aucun secret commité (`.env` ignoré, `.env.example` sans valeurs sensibles). Scan du diff avant merge.
- [ ] **CI** : GitLab OIDC + STS AssumeRoleWithWebIdentity ; **aucune clé AWS statique** ; variables protégées/masquées.
- [ ] **Terraform** : state S3 chiffré, lock DynamoDB ; pas de credentials en dur ; mots de passe générés (`random_password`) → Secrets Manager.
- [ ] **Helm/K8s** : pas de secrets en clair dans values ; `secretsStore` CSI + `secretObjects` → Secret K8s ; IRSA annotations (rôle ARN) uniquement.
- [ ] **DB** : `search_reader` least privilege (lecture seule) provisionné par Terraform (prod/staging) ; pas de CREATEROLE app.
- [ ] **OpenSearch** : FGAC activé, rôle applicatif least privilege, endpoint privé VPC, TLS.
- [ ] **Réseau** : RDS/DocumentDB/ElastiCache/OpenSearch non publics ; SG restreints.
- [ ] **App** : émulateur interdit prod/staging (guard) ; endpoint AWS HTTPS only ; `THROTTLE_ENABLED` forcé en strict env.

## 9. Preuves à capturer (pour AWS-16 dry-run)

- [ ] IDs/horodatages snapshots RDS/DocumentDB/OpenSearch + preuve de restauration testable (référence).
- [ ] Export des counts/checksums pré et post migration (par tenant/table clé).
- [ ] Version déployée : SHAs Git, tags images ECR, révisions Helm, version chart/values.
- [ ] Sortie `terraform plan/apply` (sans secrets) et état des outputs.
- [ ] Résultats `scripts/smoke-runtime.sh` + checks manuels (section 5) horodatés.
- [ ] Captures métriques/logs (5xx, latence, backlog BullMQ, outbox dead-letter) avant/après.
- [ ] Preuve de test d’isolation tenant (requête cross-tenant refusée) et d’accès non authentifié.
- [ ] Chronologie cutover + décision go/no-go + nom owner rollback/on-call.
- [ ] RPO/RTO observés/attendus et écarts → alimenter AWS-16.

---
**Références repo** : `docker-compose.yml`, `scripts/smoke-runtime.sh`, `scripts/aws-emulator-env.sh`, `infra/helm/api/templates/migration-job.yaml`, `infra/helm/{api,search}/values.yaml`, `infra/terraform/*.tf`, `.gitlab-ci.yml`, `.opencode/docs/aws-14-emulator-runbook.md`, `apps/api/src/config/env.validation.ts`.
