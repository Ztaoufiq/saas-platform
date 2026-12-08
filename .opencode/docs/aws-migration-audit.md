# Audit d'écart et ADR — Migration « 100 % AWS »

> **Tâche** : AWS-0 — audit d'écart et décisions structurantes (analyse seule).
> **Date** : 2026-12-07.
> **Statut** : audit — gate AWS-0. Document à valider avant AWS-1.
> **Périmètre** : `apps/api`, `apps/search`, `apps/web` (lecture seule), `infra/terraform`, `infra/helm`, `docker/`, `.gitlab-ci.yml`, configurations d'environnement.
> **Méthode** : audit statique du dépôt réel (lecture de fichiers, `grep`, inventaire des ressources déclarées). **Aucun `terraform plan/apply`, aucun déploiement, aucun test runtime.** Les affirmations sont référencées par fichier et ligne ; ce qui n'est pas présent est marqué **absent** ou **non vérifié**.
> **Livrable unique** : ce document. Aucun fichier `apps/`, `packages/`, `infra/`, `docker/` ni CI n'a été modifié.

---

## 1. Résumé exécutif

### 1.1 Verdict de maturité

Le dépôt dispose d'un **socle Terraform réel** (VPC, EKS, RDS, DocumentDB, ElastiCache, OpenSearch, S3, ECR) et de **charts Helm** pour `api`, `search` et `web`. Ce socle n'est cependant **pas production-ready** : les ressources stateful sont majoritairement mono-instance et sans protection de suppression, la chaîne de secrets/IAM n'est pas câblée, les migrations ne sont pas exécutées au déploiement, et l'observabilité de production n'existe pas.

En synthèse : **le « provisionné » est partiel, le « exploitable en production » est absent**. La migration doit d'abord sécuriser le socle (AWS-7 à AWS-11) avant d'ajouter les usages applicatifs AWS (S3, SES) et la CI cible.

### 1.2 Top 5 des écarts bloquants

| # | Écart bloquant | Pourquoi c'est bloquant | Tâches |
|---|---|---|---|
| 1 | **Aucune chaîne de secrets/IAM réelle** : pas de ressources Secrets Manager, pas de rôles IRSA, `secretsStore.enabled=false`, secrets créés manuellement, mots de passe DB/OpenSearch dans le state Terraform. | Impossible de déployer sans secret en clair ou sans dépendance à une action manuelle non reproductible. | AWS-7, AWS-8 à AWS-11, AWS-13 |
| 2 | **Ressources stateful non HA et non protégées** : RDS `multi_az=false` + `skip_final_snapshot=true`, DocumentDB 1 instance + `skip_final_snapshot=true`, ElastiCache 1 nœud sans TLS/AUTH. | Perte de données possible à la suppression, indisponibilité en cas de panne AZ, trafic Redis non chiffré. | AWS-8, AWS-9, AWS-10 |
| 3 | **Migrations non exécutées au déploiement** et **conflit de propriété du rôle `search_reader`** : la migration locale le crée, AWS-8 exige Terraform + Secrets Manager, le README Terraform affirme l'inverse. | Déploiement prod non reproductible ; le service search peut ne pas pouvoir se connecter à RDS. | AWS-8, AWS-13 |
| 4 | **S3 provisionné mais mort** : `aws_s3_bucket.assets` existe sans aucun usage applicatif (pas de SDK S3, pas de port `ObjectStorage`, pas de routes). | Le bucket ne sert à rien et l'absence de CORS/lifecycle/policy empêcherait même une future feature. | AWS-3, AWS-4a, AWS-4b |
| 5 | **Observabilité et CI non alignées AWS** : Prometheus/Grafana locaux uniquement, pas de CloudWatch logs/metrics/alarmes, CI sans OIDC GitLab et sans `terraform plan`/`helm lint`. | Pas d'alerting prod, pas de traces applicatives centralisées, CI dépendante de clés AWS statiques. | AWS-12, AWS-13 |

### 1.3 Décisions structurantes proposées

1. **BullMQ reste sur ElastiCache Redis** pour la migration initiale ; SQS/SNS est une décision séparée (AWS-6), pas un prérequis — **ADR-AWS-01**.
2. **SES devient le fournisseur email obligatoire en production/staging**, avec `EMAIL_PROVIDER=ses|smtp|logger` et fail-fast ; SMTP/Logger restent dev/test — **ADR-AWS-02**.
3. **CloudWatch est la cible d'observabilité de production** ; `/metrics` Prometheus reste le contrat applicatif et Prometheus/Grafana restent locaux — **ADR-AWS-03**.
4. **Le rôle `search_reader` de production est provisionné par l'infrastructure** (Terraform ou mécanisme d'administration équivalent) avec mot de passe dans Secrets Manager ; la migration `1700000000007` reste locale/dev et doit être explicitement skippée en production/staging. Le conflit documentaire actuel doit être tranché en AWS-8 (voir §3.1).
5. **S3 n'est pas un prérequis de la migration stateful** : le port `ObjectStorage` et les pièces jointes sont une feature additive (AWS-3/4a/4b), à ne pas confondre avec la bascule d'infrastructure.

---

## 2. Inventaire runtime local → cible AWS

Légende : **existe** = déclaré et utilisable ; **partiel** = déclaré mais incomplet pour la prod ; **absent** = non trouvé dans le dépôt ; **non vérifié** = non prouvable par audit statique.

| Domaine | Usage applicatif réel | État local | Cible AWS | État Terraform/Helm actuel | Écart principal | Tâche |
|---|---|---|---|---|---|---|
| **PostgreSQL** | Persistance TypeORM : tenants, users, projects, invoices, subscriptions, workflows, outbox ; migrations ; analytics SQL. | `postgres:16-alpine`, identifiants de dev, sans TLS (`docker-compose.yml:62-77`). | RDS PostgreSQL 16. | `aws_db_instance` privée, chiffrée, backups 7 j (`rds.tf:27-48`) ; endpoint dans ConfigMap Helm (`infra/helm/api/values.yaml:31-33`). | Mono-AZ, pas de deletion protection, pas de final snapshot, pas de parameter group, pas de TLS/`sslmode`, migrations absentes du déploiement, secrets hors Secrets Manager. | AWS-8 |
| **MongoDB / DocumentDB** | Mongoose : journal d'audit (`audit_logs`), agrégations analytics, dédup search côté service search. | `mongo:7`, sans auth (`docker-compose.yml:49-60`) ; URI simple (`persistence.module.ts:71-77`). | DocumentDB 5.0. | Cluster + **1 instance**, chiffré, backups 7 j, privé (`documentdb.tf:24-49`). | 1 instance, `skip_final_snapshot=true`, TLS/`retryWrites`/topologie non explicites, mot de passe en state, agrégations non testées sur DocumentDB. | AWS-9 |
| **Redis / BullMQ** | 8 files BullMQ, cache manager, refresh tokens SHA-256, OAuth state, échange OAuth one-time. | `redis:7-alpine` AOF, sans auth/TLS (`docker-compose.yml:79-91`). | ElastiCache Redis. | `aws_elasticache_cluster` 1 nœud, `default.redis7`, 1 snapshot (`elasticache.tf:11-24`) ; URI applicative `redis://host:port`. | Pas de replication group/multi-AZ/failover, pas de transit/at-rest encryption, pas d'AUTH, pas de `rediss://`. | AWS-10 |
| **Elasticsearch / OpenSearch** | Index/recherche/réconciliation/suppression ; mapping strict ; requêtes search/count avec `term: { tenantId }`. | `elasticsearch:8` single-node, sécurité désactivée (`docker-compose.yml:93-121`). | Amazon OpenSearch. | Domaine privé VPC, TLS 1.2, node-to-node, chiffrement au repos, FGAC master user (`opensearch.tf:16-66`). | 1 instance par défaut (pas de multi-AZ), pas d'utilisateur applicatif least privilege, master password en output/state, pas de deletion protection/snapshots/ISM explicites. | AWS-11 |
| **SMTP / email** | File `email` → `EMAIL_SENDER` ; factory SMTP si `SMTP_HOST`, sinon logger. | Aucun SMTP par défaut → `LoggerEmailSender` (`email-sender.factory.ts:11-17`). | Amazon SES (SESv2). | **Absent** : aucune ressource SES, aucune variable `EMAIL_PROVIDER`/`SES_*`, aucun IAM `ses:SendEmail`. | Pas de SES, pas de DKIM/SPF/DMARC/configuration set, pas de stratégie sandbox. | AWS-5 |
| **Stockage objet S3** | **Aucun usage applicatif** : pas de SDK S3, pas de port `ObjectStorage`, pas de route d'upload. | **Absent**. | S3. | `aws_s3_bucket.assets` privé, versionné, SSE AES-256, `force_destroy=true` (`s3.tf:6-38`) ; non référencé par Helm/app. | Bucket mort ; pas de CORS/lifecycle/policy applicative ; pas de port ni d'adaptateur. | AWS-3, AWS-4a, AWS-4b |
| **Secrets / IRSA** | JWT, OAuth, DB, Mongo URI, Stripe, n8n. | `.env` locaux. | Secrets Manager + IRSA. | OIDC EKS existant (`eks.tf:77-87`) ; `SecretProviderClass` et annotations SA présents dans les charts (`infra/helm/api/templates/secret-provider-class.yaml`, `serviceaccount.yaml`) ; `secretsStore.enabled=false` (`infra/helm/api/values.yaml:49-53`, `infra/helm/search/values.yaml:59-60`). | Aucune ressource Secrets Manager, aucun rôle/policy IRSA, secret Kubernetes manuel, pas de rotation. | AWS-7 |
| **Monitoring / logs** | Prometheus applicatif `/api/v1/metrics` (API et search), logs Pino + correlation IDs. | Prometheus + Grafana Docker (`docker-compose.yml:123-149`, `docker/prometheus/prometheus.yml:5-17`). | CloudWatch Logs/Metrics/Alarms (+ SNS), agent EKS. | EKS logs control plane `api`/`audit` (`eks.tf:49`) ; aucune ressource CloudWatch. | Pas de logs applicatifs centralisés, pas de métriques/alarmes CloudWatch, pas d'agent Fluent Bit/ADOT. | AWS-12 |
| **CI / registry** | Build, tests, images Docker API/Web/Search. | npm scripts locaux. | ECR + GitLab CI avec OIDC. | 3 repos ECR avec scan on push et lifecycle (`ecr.tf:4-101`) ; job `docker` (`gitlab-ci.yml:107-139`). | Clés AWS statiques, pas d'OIDC GitLab, aucun job Terraform/Helm, pas de migration/déploiement. | AWS-13 |

---

## 3. Constats détaillés par domaine

### 3.1 PostgreSQL / RDS

**Ce qui existe**
- Instance privée, chiffrée au repos, backups 7 jours : `rds.tf:27-48` (`storage_encrypted = true` L34, `backup_retention_period = 7` L43, `publicly_accessible = false` L46).
- Sous-réseaux privés et security group EKS-only : `rds.tf:20-25`, `security-groups.tf:130-165`.
- Accès applicatif par ConfigMap + Secret Kubernetes : `infra/helm/api/values.yaml:24-47`.
- Migrations versionnées et `synchronize: false` : `apps/api/data-source.ts:33-35`, `persistence.module.ts:56-59`.

**Écarts**
- **Mono-AZ** : `multi_az = false` (`rds.tf:39`).
- **Suppression sans filet** : `skip_final_snapshot = true` (`rds.tf:42`), aucun `deletion_protection`, aucun `final_snapshot_identifier`.
- **Pas de parameter group** : aucun `parameter_group_name` ; donc pas de `rds.force_ssl`, pas de tuning applicatif.
- **Pas de TLS applicatif** : ni `ssl` dans `data-source.ts:17-36`, ni `sslmode` dans la configuration Nest (`configuration.ts:5-14`) ; l'URI/les options ne portent aucune contrainte TLS.
- **Pas de migrations au déploiement** : le Dockerfile API se termine par `CMD ["node", "apps/api/dist/main.js"]` (`docker/api/Dockerfile:56`) ; le Deployment Helm n'a ni initContainer ni Job de migration (`infra/helm/api/templates/deployment.yaml:22-63`) ; la CI ne lance aucune migration (`.gitlab-ci.yml`).
- **Secrets** : mot de passe généré par `random_password` (`rds.tf:6-18`) et injecté dans l'instance (`rds.tf:37`) ; il n'existe **aucune** ressource `aws_secretsmanager_secret` (grep global). Le mot de passe est donc dans le state Terraform (backend S3 chiffré, sans KMS explicite : `backend.tf:13-20`).
- **Rôle `search_reader`** :
  - la migration `apps/api/src/migrations/1700000000007-CreateSearchReaderRole.ts:44-133` crée le rôle, exige des privilèges `CREATEROLE` et l'ownership de la base (commentaires L28-32), et exige `SEARCH_READER_PASSWORD` en production/staging (L122-133) ;
  - le README Terraform affirme que la création est **volontairement portée par les migrations** et qu'aucun provider PostgreSQL n'est configuré (`infra/terraform/README.md:92-100`) ;
  - AWS-8 exige au contraire **Terraform (`rds_superuser`) + Secrets Manager**, avec migration skippée en prod/staging (`.opencode/TASKS.md:230`).
  - **Conflit réel à trancher en AWS-8** : les deux stratégies sont incompatibles telles qu'écrites. L'audit recommande la décision AWS-8 (infra-owned) et la mise à jour du README Terraform.
- **Accès réseau depuis la CI** : RDS est privé ; un provider PostgreSQL Terraform ne peut pas s'y connecter depuis un runner GitLab hors VPC. La solution devra préciser le mécanisme (job EKS, Lambda en VPC, bastion éphémère) ou conserver une migration exécutée dans le cluster avec un rôle administrateur dédié.

### 3.2 DocumentDB

**Ce qui existe**
- Cluster privé, chiffré, backups 7 jours : `documentdb.tf:24-39` (`storage_encrypted = true` L36, `backup_retention_period = 7` L34).
- Sous-réseaux privés + SG EKS-only : `documentdb.tf:17-22`, `security-groups.tf:167-202`.
- Repository audit Mongoose filtré par tenant : `apps/api/src/infra/persistence/mongoose/audit-log.repository.ts:16-32` ; index `tenantId` + `createdAt` : `schemas/audit-log.schema.ts:30-31`.

**Écarts**
- **Une seule instance** : `count = 1` (`documentdb.tf:41-49`) ; pas de topologie multi-AZ.
- **Suppression sans filet** : `skip_final_snapshot = true` (`documentdb.tf:33`) ; pas de `deletion_protection`.
- **TLS / topologie / `retryWrites` non explicites** : la connexion applicative est réduite à `uri: config.get('database.mongoUri')` (`persistence.module.ts:71-77`). Aucun `tls=true`, `retryWrites=false`, `directConnection` ou `replicaSet` dans le dépôt. Le paramètre de cluster DocumentDB `tls` n'est pas déclaré : **valeur par défaut non auditée**.
- **Version** : moteur cible `5.0.0` (`variables.tf:69-73`) alors que le local et le driver sont MongoDB 7 / Mongoose 8.9 (`docker-compose.yml:50`, `apps/api/package.json:45`). La compatibilité DocumentDB 5.0 n'est **pas testée**.
- **Agrégations non prouvées** : analytics utilise `$match` sur `tenantId` (`apps/api/src/infra/analytics/typeorm-analytics.service.ts:138-139`) ; aucun test runtime ne prouve ce pipeline sur DocumentDB.
- **Secrets** : `random_password.docdb` (`documentdb.tf:5-15`, L29), aucune ressource Secrets Manager.

### 3.3 ElastiCache Redis / BullMQ

**Ce qui existe**
- Cluster privé, SG EKS-only : `elasticache.tf:11-24`, `security-groups.tf:204-239`.
- 8 files déclarées dans `packages/shared/src/constants/index.ts:14-24` : `email`, `audit`, `events`, `billing`, `n8n`, `search`, `outbox`, `search.reconcile`.
- Files réellement enregistrées côté API : `audit`, `email`, `events`, `n8n`, `search`, `outbox` (`queue.module.ts:26-31`). La constante `billing` existe mais **n'est enregistrée nulle part** dans `apps/`.
- Fan-out outbox vers `events`, `n8n`, `search` (`domain-event.fanout.ts:43-61`) ; `events` est la file canonique du mark `PROCESSED` (`outbox-relay.processor.ts:27-29`).
- État applicatif dépendant de Redis : refresh tokens (`redis-refresh-token-store.service.ts:22-55`), OAuth state (`redis-oauth-state-store.service.ts:17-38`), échange OAuth one-time (`oauth-exchange.service.ts:11-24`), cache (`redis-cache.module.ts:9-21`), BullMQ.

**Écarts**
- **Aucune HA** : `aws_elasticache_cluster` mono-nœud (`elasticache.tf:11-24`) ; absence de `aws_elasticache_replication_group`, d'`automatic_failover_enabled`, de multi-AZ.
- **Aucun chiffrement** : pas de `transit_encryption_enabled`, pas d'`at_rest_encryption_enabled`.
- **Aucune authentification** : pas de `auth_token`/`aws_elasticache_user` ; l'accès repose uniquement sur le security group, donc tout pod du SG EKS peut lire/écrire.
- **Client non TLS** : `redis://` construit en dur (`redis-cache.module.ts:13-16`) ; connexion BullMQ par `host`/`port` seulement (`bullmq-root-options.ts:8-14`). Un endpoint `rediss://` ne serait pas supporté sans modification.
- **`REDIS_URI` inutilisé** : présent dans `docker-compose.yml:33`, mais aucun code applicatif ne le lit (grep : seule occurrence compose).
- Impact direct : bascule vers un Redis managé avec AUTH/TLS **impossible sans évolution code** (AWS-10).

### 3.4 OpenSearch

**Ce qui existe**
- Domaine privé VPC : `opensearch.tf:38-41` ; SG EKS-only : `security-groups.tf:241-277`.
- Chiffrement au repos et node-to-node : `opensearch.tf:43-49`.
- HTTPS obligatoire et TLS ≥ 1.2 : `opensearch.tf:51-54`.
- FGAC + base d'utilisateurs interne + master user : `opensearch.tf:56-63`.
- Politique d'accès bornée au VPC : `opensearch.tf:69-90`.

**Écarts**
- **Pas de HA par défaut** : `opensearch_instance_count` vaut `1` (`variables.tf:173-177`) ; `zone_awareness_enabled` n'est vrai que si `instance_count > 1` (`opensearch.tf:23-29`). Multi-AZ donc **non garanti**.
- **Pas de deletion protection / snapshots explicites** : aucun `deletion_protection`, aucun `snapshot_options`, aucun repository de snapshots manuel. Les snapshots automatisés AWS ne sont pas auditables ici.
- **Pas d'utilisateur applicatif least privilege** : c'est le master user qui alimente `ELASTICSEARCH_USER`/`ELASTICSEARCH_PASS` (`infra/terraform/README.md:102`, `infra/helm/search/values.yaml:66-67`). Le master password est un output sensible (`outputs.tf:71-74`) et n'est pas dans Secrets Manager.
- **Politique large** : `Principal: { AWS: "*" }` avec `Action: "es:*"` et condition `aws:SourceVpc` (`opensearch.tf:72-88`). La condition borne au VPC, mais tout principal du VPC est autorisé par la policy ; la restriction réelle dépend de FGAC.
- **Isolation tenant** :
  - recherche et comptage portent bien `term: { tenantId }` (`elasticsearch-query.repository.ts:40`, `elasticsearch-index.repository.ts:123-126`) ;
  - `get`/`delete`/`upsert` utilisent un `_id` déterministe préfixé par `tenantId` (`elasticsearch-index.repository.ts:30-41`, `43-64`, `66-88`, `90-121`) et **pas** un filtre `term` ; l'isolation repose sur la construction de l'id, pas sur une clause de requête.
  - Le mapping `tenantId` est un `keyword` strict (`elasticsearch.mappings.ts:7-17`).
- **Pas de template d'index / ISM** : seul le mapping applicatif est créé (`elasticsearch.mappings.ts:19-40`).

### 3.5 S3

**Ce qui existe**
- `aws_s3_bucket.assets` : privé (`block_public_*`), versionné, SSE AES-256 (`s3.tf:6-38`).
- `force_destroy = true` (`s3.tf:8`) — pratique pour une démo, **risqué en production**.
- Output `assets_bucket` (`outputs.tf:41-44`).

**Écarts**
- **Aucun usage applicatif** : pas de dépendance `@aws-sdk/client-s3` (grep `@aws-sdk` : uniquement une peer optionnelle dans `package-lock.json`), pas de port `ObjectStorage`, pas de route d'upload, pas de référence au bucket dans Helm.
- **Pas de CORS**, **pas de lifecycle** sur `assets` (`s3.tf` ne contient qu'un lifecycle pour `tfstate`, L76-89), **pas de bucket policy applicative**.
- Conclusion : le bucket est **provisionné mais mort** ; il faut soit l'utiliser via AWS-3/4a/4b, soit le documenter comme ressource réservée.

### 3.6 SES / email

**Ce qui existe**
- Port `EmailSender` et deux adaptateurs : `SmtpEmailSender` (`smtp-email.sender.ts:9-38`) et `LoggerEmailSender` (`logger-email.sender.ts`).
- Factory partagée : `createEmailSender` retourne SMTP si `SMTP_HOST`, sinon logger (`email-sender.factory.ts:11-17`).
- Configuration SMTP : `configuration.ts:54-63` ; validation : `env.validation.ts:163-196`.

**Écarts**
- **Aucun SES** : aucune ressource `aws_ses_*`, aucune policy `ses:SendEmail` (grep global).
- **Aucun `EMAIL_PROVIDER`** : le choix est implicite (`SMTP_HOST` ou logger), sans fail-fast en production.
- **Pas de délivrabilité** : pas d'identité de domaine vérifiée, pas de DKIM/SPF/DMARC, pas de configuration set (bounces/complaints), pas de gestion de la sandbox SES.
- **Le fallback logger est silencieux** : en production mal configurée, les emails seraient seulement loggés, sans échec de démarrage.

### 3.7 Secrets / IRSA

**Ce qui existe**
- Provider OIDC EKS : `aws_iam_openid_connect_provider.eks` (`eks.tf:77-87`), output `oidc_provider_arn` (`outputs.tf:11-14`).
- `SecretProviderClass` API et search : `infra/helm/api/templates/secret-provider-class.yaml:1-29`, `infra/helm/search/templates/secret-provider-class.yaml:1-27`.
- Annotations de service account supportées : `infra/helm/api/templates/serviceaccount.yaml:8-11`, `infra/helm/search/templates/serviceaccount.yaml:8-11`.
- Service account search partagé par `search-api` et `search-worker` (`deployment-api.yaml:30`, `deployment-worker.yaml:30`).

**Écarts**
- **Aucune ressource Secrets Manager** : grep global `aws_secretsmanager` = 0 occurrence dans `infra/terraform`.
- **Aucun rôle IRSA** : seuls les rôles `eks_cluster` et `eks_nodes` existent (`eks.tf:22,103`) ; aucune trust policy `sts:AssumeRoleWithWebIdentity` pour les service accounts.
- **Désactivé par défaut** : `secretsStore.enabled: false` (`api/values.yaml:53`, `search/values.yaml:60`) ; le mode documenté reste la création manuelle du Secret (`infra/helm/README.md:69-75`).
- **Rotation absente** : `random_password` avec `keepers = { rotation = var.environment }` (`rds.tf:15-17`, `documentdb.tf:12-14`, `opensearch.tf:13`) ne réalise pas une rotation automatique ; aucune `enableSecretRotation`.
- **Secrets dans le state** : mots de passe RDS, DocumentDB, OpenSearch générés localement ; l'output OpenSearch est `sensitive` mais reste dans le state (`outputs.tf:71-74`). Le backend S3 active `encrypt = true` mais sans `kms_key_id` explicite (`backend.tf:13-20`).

### 3.8 Observabilité

**Ce qui existe**
- Endpoint Prometheus API : `GET /api/v1/metrics` (`apps/api/src/modules/monitoring/metrics.controller.ts:18-23`, préfixe global `/api/v1`).
- Endpoint Prometheus search : `apps/search/src/modules/monitoring/metrics.controller.ts:23`.
- Logs structurés Pino avec correlation IDs : `apps/api/src/app.module.ts:45-60`, middleware de corrélation.
- Scrape Prometheus local : `docker/prometheus/prometheus.yml:5-17` (API 3001, search 3003).
- Grafana local : `docker-compose.yml:136-149`.

**Écarts**
- **Aucun CloudWatch** : pas de log group, pas de métrique custom, pas d'alarme, pas de topic SNS (grep global).
- **Aucun agent de collecte** : pas de Fluent Bit, CloudWatch agent ou ADOT dans les charts ou le Terraform.
- **Logs EKS partiels** : seuls `api` et `audit` sont activés (`eks.tf:49`) ; pas de logs applicatifs, pas de rétention définie.
- **Pas de dashboards/alarmes** : la valeur `prom-client` est disponible mais non exploitée par une plateforme managée.
- Prometheus/Grafana auto-hébergés ne sont **pas** une cible de production acceptable dans le périmètre « zéro stateful hors EKS » (voir ADR-AWS-03).

### 3.9 CI/CD

**Ce qui existe**
- Stages `lint`, `test`, `build`, `docker` (`.gitlab-ci.yml:28-32`).
- Job `docker` : build et push des images API, Web, Search vers ECR (`.gitlab-ci.yml:107-139`), y compris le tag `latest`.
- ECR : 3 repositories, scan on push, lifecycle de rétention (`ecr.tf:4-101`).

**Écarts**
- **Clés statiques** : la CI documente et utilise `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` (`.gitlab-ci.yml:22-24`) ; aucun `id_tokens` GitLab, aucune trust policy OIDC GitLab.
- **Aucun job Terraform ni Helm** : `grep terraform|helm` dans `.gitlab-ci.yml` = 0 occurrence. Le brief de la tâche AWS-0 mentionnait « `terraform validate` seulement » ; le dépôt réel ne contient **même pas** ce job. C'est un écart à ajouter en AWS-13.
- **Aucun déploiement ni migration** : pas de stage `deploy`, pas de `helm upgrade`, pas de job de migration.
- **Distinction importante** : l'OIDC GitLab (CI) est **distinct** du provider OIDC EKS (IRSA). Les deux trust policies doivent être séparées.

### 3.10 BullMQ et outbox

- Le pattern outbox est le point d'ancrage de l'événementiel : l'entrée `OutboxEntry` est écrite en PostgreSQL avec l'entité métier, puis le relay publie vers `events`, `n8n`, `search` (`domain-event.fanout.ts:43-61`).
- La file canonique `events` conditionne le mark `PROCESSED` ; `n8n` et `search` sont best-effort (`outbox-relay.processor.ts:27-29`).
- Redis est donc **obligatoire** au fonctionnement de l'outbox, des consumers audit/email, de la réconciliation search et de l'état auth (refresh tokens/OAuth state). Une migration SQS/SNS impliquerait de réécrire le relay, les consumers et la sémantique de retry/DLQ : c'est bien une décision séparée (AWS-6), pas un prérequis de la bascule infra.

---

## 4. Mapping local → AWS et décisions

### 4.1 Tableau de mapping

| Composant local | Cible AWS | Décision | Justification | Alternative rejetée (pour l'instant) |
|---|---|---|---|---|
| PostgreSQL Docker | RDS PostgreSQL 16 | Conserver PostgreSQL, ajouter HA/TLS/secrets/migrations | Modèle relationnel, migrations et transactions existants | Aurora (coût/complexité), DynamoDB (hors périmètre) |
| MongoDB Docker | DocumentDB 5.0 | Conserver Mongo-like managé | Audit/analytics déjà en Mongoose | MongoDB Atlas (SaaS externe, hors cible AWS) |
| Redis Docker | ElastiCache Redis | **ADR-AWS-01** : conserver Redis/BullMQ | Outbox, 8 files, refresh tokens, OAuth state | SQS/SNS (AWS-6), MemoryDB |
| Elasticsearch Docker | Amazon OpenSearch | Conserver OpenSearch managé | Domaine Terraform déjà présent | Elastic Cloud (SaaS externe) |
| SMTP local | SES (SESv2) | **ADR-AWS-02** : SES en prod/staging | Délivrabilité, IAM, observabilité | SMTP tiers, reste logger (dev/test) |
| Aucun stockage objet | S3 `assets` | **AWS-3/4a/4b** : port + adaptateur + pièces jointes | Bucket déjà provisionné, feature additive | EFS (mauvais pour objets), stockage local |
| `.env` / Secret manuel | Secrets Manager + IRSA | **AWS-7** | Supprimer les secrets manuels et les clés statiques | SSM Parameter Store (possible mais moins intégré CSI) |
| Prometheus/Grafana locaux | CloudWatch (+ AMP optionnel) | **ADR-AWS-03** | Logs/métriques/alarmes managés | Prometheus/Grafana auto-hébergés (exclus prod) |
| ECR + CI statique | ECR + GitLab OIDC | **AWS-13** | Supprimer les clés AWS longue durée | Clés IAM statiques (à supprimer) |

### 4.2 ADR-AWS-01 — BullMQ reste sur ElastiCache Redis

| Champ | Valeur |
|---|---|
| **Statut** | Proposé (à valider au gate AWS-0) |
| **Date** | 2026-12-07 |
| **Décideurs** | Équipe plateforme / architecture |
| **Tâches liées** | AWS-10 (Redis prod), AWS-6 (décision SQS/SNS séparée) |

**Contexte**
Le système repose sur BullMQ et un outbox transactionnel : 8 files déclarées dans `QUEUES`, 7 réellement enregistrées/consommées (`billing` n'est enregistrée nulle part), fan-out `events`/`n8n`/`search`, relay avec `FOR UPDATE SKIP LOCKED`, retries/DLQ. Redis porte aussi le cache, les refresh tokens (SHA-256) et l'OAuth state. Une migration vers SQS/SNS imposerait de réécrire le relay, les processors, la propagation de corrélation, la sémantique de retry/DLQ et l'idempotence.

**Décision**
Pour la migration initiale, **BullMQ reste sur ElastiCache Redis** (managé AWS). La cible devra ajouter replication group, multi-AZ/failover, chiffrement transit/repos, AUTH et `rediss://` (AWS-10). SQS/SNS fera l'objet d'un ADR et d'un spike séparés (AWS-6), sans bloquer AWS-1 à AWS-13.

**Conséquences**
- Positives : pas de réécriture événementielle, préservation de l'outbox et des tests existants, migration d'infrastructure seule.
- Négatives : dépendance à Redis pour l'état auth et les files ; coût ElastiCache HA ; nécessité d'adapter les clients pour TLS/AUTH.
- Risque : un Redis unique reste un point de contention ; la HA ElastiCache devra être dimensionnée.

**Alternatives**
- SQS/SNS immédiat : rejeté pour cette phase (réécriture, perte de la sémantique BullMQ, délai).
- Amazon MQ : rejeté (non compatible BullMQ sans adaptation).
- MemoryDB : rejeté (coût, pas nécessaire pour un cache/queue).

**Tâches**
AWS-10 (Redis prod), AWS-6 (ADR SQS/SNS), AWS-7 (AUTH via Secrets Manager), AWS-13 (charts/CI).

### 4.3 ADR-AWS-02 — SES pour la production/staging

| Champ | Valeur |
|---|---|
| **Statut** | Proposé (à valider au gate AWS-0) |
| **Date** | 2026-12-07 |
| **Décideurs** | Équipe plateforme / produit |
| **Tâches liées** | AWS-5, AWS-7, AWS-13 |

**Contexte**
`createEmailSender` choisit SMTP si `SMTP_HOST` est présent, sinon `LoggerEmailSender`. En production, une configuration absente enverrait les emails dans les logs sans échouer. Aucune infrastructure SES/DKIM/SPF/DMARC n'existe.

**Décision**
Introduire `EMAIL_PROVIDER=ses|smtp|logger` :
- `ses` : obligatoire en production/staging, avec fail-fast au bootstrap si la configuration SES est incomplète ;
- `smtp` : conservé pour le dev/test et les environnements transitoires ;
- `logger` : dev/test uniquement.

La cible SES utilisera SESv2, une identité de domaine vérifiée, DKIM, SPF/DMARC, un configuration set (bounces/complaints) et une suppression list. L'IAM sera limité à `ses:SendEmail` (et éventuellement `ses:Get*` de diagnostic). La sortie de sandbox SES est un prérequis de mise en production.

**Conséquences**
- Positives : délivrabilité, observabilité des bounces, pas de fallback silencieux en prod.
- Négatives : configuration DNS (SPF/DKIM/DMARC) et validation de domaine ; coût/quotas SES ; sandbox à lever.
- L'émulateur AWS peut tester l'appel SES mais **ne prouve pas** la délivrabilité.

**Alternatives**
- SMTP tiers : rejeté comme cible principale (SaaS externe, pas d'IAM AWS, observabilité moindre).
- Logger en prod : rejeté (perte silencieuse d'emails).

**Tâches**
AWS-5 (adaptateur + Terraform SES), AWS-7 (IAM IRSA), AWS-13 (valeurs/charts), AWS-14 (smoke émulateur).

### 4.4 ADR-AWS-03 — CloudWatch pour l'observabilité de production

| Champ | Valeur |
|---|---|
| **Statut** | Proposé (à valider au gate AWS-0) |
| **Date** | 2026-12-07 |
| **Décideurs** | Équipe plateforme / SRE |
| **Tâches liées** | AWS-12, AWS-7, AWS-13 |

**Contexte**
L'observabilité actuelle est locale : Prometheus scrape `/api/v1/metrics` sur l'API et search, Grafana est lancé par Docker Compose. EKS n'exporte que les logs control plane `api`/`audit`. Il n'y a ni logs applicatifs centralisés, ni alarmes, ni rétention définie.

**Décision**
CloudWatch est la cible de production :
- logs EKS et applicatifs vers CloudWatch Logs avec rétention explicite (agent Fluent Bit ou CloudWatch agent, choix consigné en AWS-12) ;
- métriques CloudWatch/Container Insights et alarmes (5xx, latence, profondeur de files, santé DB) ;
- notifications via SNS ;
- policies IRSA `logs:PutLogEvents` / `cloudwatch:PutMetricData` (AWS-7).

L'endpoint `/api/v1/metrics` (Prometheus) **reste un contrat applicatif** et Prometheus/Grafana restent locaux pour le dev. Si un besoin de PromQL managé apparaît, Amazon Managed Service for Prometheus (AMP) est l'option retenue, mais **pas** Prometheus/Grafana auto-hébergés en production.

**Conséquences**
- Positives : pas de stateful d'observabilité à exploiter, intégration IAM/alerte, rétention maîtrisée.
- Négatives : coût logs/métriques, moins de flexibilité PromQL que Prometheus, nécessité d'un agent.
- Le contrat `/metrics` évite de réécrire les collecteurs applicatifs.

**Alternatives**
- Prometheus/Grafana auto-hébergés sur EKS : rejeté (stateful, exploitation, sauvegardes).
- AMP + Amazon Managed Grafana : option si PromQL devient indispensable ; coût/complexité supérieurs pour la phase initiale.

**Tâches**
AWS-12 (infra observabilité + runbook), AWS-7 (IRSA), AWS-13 (charts), AWS-15/16 (cutover/dry-run).

---

## 5. Écarts Terraform / Helm / CI priorisés

Légende : **existe** = présent et utilisable ; **partiel** = présent mais insuffisant ; **absent** = non trouvé.

| Écart | État | Impact | Tâche | Criticité | Preuve |
|---|---|---|---|---|---|
| RDS mono-AZ | partiel | Indisponibilité en panne AZ | AWS-8 | Critique | `rds.tf:39` |
| RDS `skip_final_snapshot=true`, pas de deletion protection | partiel | Perte de données irréversible | AWS-8, AWS-13 | Critique | `rds.tf:42` |
| RDS sans parameter group personnalisé / `force_ssl` | partiel | TLS non imposé, tuning absent | AWS-8 | Élevée | `rds.tf:27-48` |
| RDS sans TLS côté application | absent | Trafic DB non chiffré | AWS-8 | Critique | `data-source.ts:17-36`, `configuration.ts:5-14` |
| Migrations absentes du déploiement | absent | Schéma non appliqué en prod | AWS-8, AWS-13 | Critique | `docker/api/Dockerfile:56`, `deployment.yaml:22-63`, `.gitlab-ci.yml` |
| `search_reader` : conflit migration vs Terraform | partiel | Search ne peut pas se connecter en prod | AWS-8 | Critique | migration `1700000000007:28-133`, `infra/terraform/README.md:92-100`, `TASKS.md:230` |
| DocumentDB 1 instance + skip snapshot | partiel | Perte de données / pas de HA | AWS-9 | Critique | `documentdb.tf:33,41-49` |
| DocumentDB TLS/`retryWrites`/topologie non explicites | absent | Connexion non conforme/fragile | AWS-9 | Élevée | `persistence.module.ts:71-77` |
| DocumentDB 5.0 vs Mongoose 8 non testé | non vérifié | Risque de compatibilité runtime | AWS-9 | Élevée | `variables.tf:69-73`, `package.json:45` |
| ElastiCache mono-nœud | partiel | Indisponibilité, pas de failover | AWS-10 | Critique | `elasticache.tf:11-24` |
| ElastiCache sans TLS/AUTH | absent | Trafic Redis non chiffré, accès SG-only | AWS-10 | Critique | `elasticache.tf:11-24`, `redis-cache.module.ts:13-16`, `bullmq-root-options.ts:8-14` |
| OpenSearch 1 instance par défaut | partiel | Pas de multi-AZ | AWS-11 | Élevée | `variables.tf:173-177`, `opensearch.tf:23-29` |
| OpenSearch sans deletion protection/snapshots | absent | Perte de domaine/index | AWS-11 | Élevée | `opensearch.tf:16-66` |
| OpenSearch master user utilisé par l'app | partiel | Pas de least privilege | AWS-11 | Élevée | `infra/terraform/README.md:102`, `search/values.yaml:66-67` |
| OpenSearch policy `Principal:*`, `es:*` | partiel | Surface d'accès large dans le VPC | AWS-11 | Moyenne | `opensearch.tf:72-88` |
| S3 `assets` sans usage applicatif | partiel | Bucket mort, feature absente | AWS-3, AWS-4a, AWS-4b | Élevée | `s3.tf:6-38`, absence de SDK/port |
| S3 `assets` sans CORS/lifecycle/policy | absent | Upload navigateur et hygiène impossibles | AWS-3, AWS-13 | Élevée | `s3.tf:6-38` |
| S3 `force_destroy=true` | partiel | Suppression accidentelle | AWS-13 | Moyenne | `s3.tf:8` |
| SES absent | absent | Emails prod non délivrés | AWS-5 | Critique | grep `aws_ses` = 0 |
| `EMAIL_PROVIDER` absent | absent | Pas de fail-fast prod | AWS-5 | Élevée | `email-sender.factory.ts:11-17` |
| Secrets Manager absent | absent | Secrets manuels/state | AWS-7 | Critique | grep `aws_secretsmanager` = 0 |
| IRSA absente | absent | Pas d'accès AWS pod-level | AWS-7 | Critique | `eks.tf:22,103` (seuls rôles cluster/nodes) |
| `secretsStore.enabled=false` | partiel | Mode manuel par défaut | AWS-7, AWS-13 | Élevée | `api/values.yaml:53`, `search/values.yaml:60` |
| Rotation des secrets absente | absent | Secrets non rotés | AWS-7 | Moyenne | `rds.tf:15-17` |
| CloudWatch logs/metrics/alarms absents | absent | Pas d'alerting prod | AWS-12 | Critique | grep CloudWatch = 0 |
| Agent Fluent Bit/ADOT absent | absent | Pas de collecte logs | AWS-12 | Élevée | aucun fichier |
| CI avec clés AWS statiques | partiel | Clés longue durée | AWS-13 | Critique | `.gitlab-ci.yml:22-24` |
| CI sans OIDC GitLab | absent | Pas de credentials éphémères | AWS-13 | Élevée | `.gitlab-ci.yml` |
| CI sans Terraform/Helm | absent | Pas de validation infra | AWS-13 | Élevée | `grep terraform/helm` = 0 |
| CI sans migration/déploiement | absent | Livraison non automatisée | AWS-13 | Élevée | `.gitlab-ci.yml` |
| ECR scan + lifecycle | existe | Bonne base registry | AWS-13 | — | `ecr.tf:4-101` |
| OIDC EKS | existe | Base IRSA disponible | AWS-7 | — | `eks.tf:77-87` |
| OpenSearch VPC/TLS/FGAC | existe | Base managée correcte | AWS-11 | — | `opensearch.tf:16-66` |
| Outbox/fan-out BullMQ | existe | Base événementielle solide | AWS-6 | — | `domain-event.fanout.ts:43-61` |

---

## 6. Séquencement recommandé

Ordre proposé (les dépendances sont explicites ; les tâches « code » peuvent être développées avec mocks avant l'infra réelle) :

1. **AWS-0 — ce gate**. Valider l'audit, les 3 ADR, le conflit `search_reader`, et les arbitrages de coût.
2. **AWS-1 puis AWS-2** — configuration AWS commune (région, endpoint émulateur, credentials chain) puis socle `infra/aws` et factories SDK. **Dépendance racine** de tout code AWS ; entièrement testable avec mocks.
3. **AWS-7 — Secrets Manager + IRSA**. À faire tôt : AWS-8 à AWS-12 en dépendent pour les secrets et les permissions. Peut être préparé avec `helm template` et des valeurs factices, mais l'IAM réelle n'est pas prouvable par émulateur.
4. **AWS-8 / AWS-9 / AWS-10 / AWS-11 — stateful production**. Ordre conseillé : PostgreSQL (AWS-8) d'abord, car il porte les migrations et `search_reader` ; puis DocumentDB (AWS-9), Redis (AWS-10), OpenSearch (AWS-11). Les évolutions de configuration peuvent être codées et testées unitairement avant l'infra ; les tests réels (TLS, agrégations, isolation) exigent l'environnement.
5. **AWS-3 → AWS-4a → AWS-4b — S3 et pièces jointes**. Indépendant de la bascule stateful ; peut avancer en parallèle après AWS-1/2. S3 mockable ; le flux presign/CORS se valide avec l'émulateur puis en staging.
6. **AWS-5 — SES**. Après AWS-1/2 et AWS-7 (IAM). Mockable via SESv2 ; la délivrabilité réelle n'est validée qu'en staging/prod (sandbox levée).
7. **AWS-12 — Observabilité**. Après AWS-0 et AWS-7 ; peut être préparé plus tôt, mais l'activation des agents et des alarmes dépend du cluster et des rôles IRSA.
8. **AWS-6 — ADR SQS/SNS**. En parallèle après le gate ; ne bloque pas la migration initiale (ADR-AWS-01). Un éventuel choix SQS créerait des tâches séparées.
9. **AWS-13 — finalisation Terraform/Helm/CI**. Après AWS-3, AWS-4b, AWS-5, AWS-6 et AWS-7 à AWS-12. Inclut le job de migration, GitLab OIDC, `terraform plan`/analyzer et `helm lint/template`.
10. **AWS-14 — parité locale émulateur**. Après AWS-1/3/5 (et AWS-6 si SQS) ; smoke e2e reproductible.
11. **AWS-15 puis AWS-16 — runbook et dry-run**. En dernier ; dépend de toutes les briques et exige des tests de restauration réels (RPO/RTO).

**Ce qui peut être mocké**
- AWS-1/2 : configuration et clients SDK.
- AWS-3 : S3 (client mocké, tests cross-tenant, expiration d'URL).
- AWS-4a : repository/use cases avec S3 mocké.
- AWS-5 : SESv2 (mock/émulateur), pas la délivrabilité.
- AWS-8/9/10/11 : tests unitaires de configuration et d'options ; les tests d'intégration TLS/agrégations/isolation exigent une vraie base.
- AWS-12 : policies et manifests ; les alarmes ne sont prouvables qu'en environnement.

**Ce qui ne peut pas être prouvé par l'émulateur**
- IAM/IRSA réelle, security groups, VPC, chiffrement managé, multi-AZ, délivrabilité SES, comportement DocumentDB/OpenSearch managés, restauration RDS/DocumentDB.

---

## 7. Critères de sortie du gate AWS-0

Checklist vérifiable avant de lancer AWS-1 :

- [ ] Ce document est relu et validé par le reviewer/architecte.
- [ ] Les 3 ADR (BullMQ/ElastiCache, SES, CloudWatch) sont acceptés ou amendés explicitement.
- [ ] Le conflit `search_reader` est tranché : propriétaire (Terraform vs migration), mécanisme d'accès réseau, stockage du mot de passe (Secrets Manager) et comportement de la migration en prod/staging.
- [ ] La cible de migrations au déploiement est choisie (Job Helm `pre-upgrade`/`post-install`, initContainer, ou tâche CI dans le cluster).
- [ ] Le budget est validé pour : RDS Multi-AZ, DocumentDB ≥ 2 instances, ElastiCache replication group, OpenSearch ≥ 3 nœuds data, CloudWatch (logs/métriques), NAT.
- [ ] Les décisions de sécurité sont validées : suppression des clés AWS statiques, OIDC GitLab distinct d'EKS, TLS partout (RDS, DocumentDB, Redis, OpenSearch), `deletion_protection` et final snapshots.
- [ ] Le périmètre AWS-6 est confirmé : aucune migration SQS/SNS dans cette phase.
- [ ] Le sort du bucket S3 `assets` est confirmé : utilisé par AWS-3/4a/4b ou documenté comme réservé.
- [ ] Aucun secret n'est présent dans ce document ou dans le diff.
- [ ] Aucun code runtime n'a été modifié pour AWS-0 (vérifiable par `git status`).

---

## 8. Risques et questions ouvertes

| # | Risque / question | Impact | Statut |
|---|---|---|---|
| 1 | **Budget** : Multi-AZ RDS, 2+ instances DocumentDB, replication group ElastiCache, 3 nœuds OpenSearch, CloudWatch, NAT par AZ. | La cible HA peut dépasser le budget prévu. | À trancher hors périmètre technique (produit/finance). |
| 2 | **IAM réelle non prouvée par l'émulateur** : l'émulateur AWS ne valide ni les trust policies, ni IRSA, ni les security groups. | Faux sentiment de sécurité avant staging. | À valider en staging (AWS-13/14/15). |
| 3 | **DocumentDB 5.0 vs Mongoose 8** : compatibilité des agrégations audit/analytics et des options de connexion non testée. | Blocage possible en AWS-9. | À tester réellement (AWS-9). |
| 4 | **`search_reader` sur RDS non-superuser** : la migration suppose `CREATEROLE`/ownership ; le README Terraform dit l'inverse d'AWS-8. | Le service search peut ne pas démarrer. | Décision ferme AWS-8 ; conflit documentaire à corriger. |
| 5 | **Coût du multi-AZ** : chaque ressource HA double au minimum l'infrastructure. | Arbitrage disponibilité/coût. | À trancher produit. |
| 6 | **OIDC GitLab distinct de l'OIDC EKS** : deux providers, deux trust policies, deux audiences. | Confusion possible et faille si le `sub` n'est pas restreint. | À implémenter en AWS-13 avec revue sécurité. |
| 7 | **SMTP vs SES** : le SMTP reste utile en dev/test, mais SES impose DKIM/SPF/DMARC et la sortie de sandbox. | Délivrabilité et délais de validation DNS. | ADR-AWS-02 ; sortie sandbox à planifier. |
| 8 | **Prometheus vs CloudWatch** : PromQL et dashboards existants ne se transposent pas automatiquement. | Perte de familiarité/outillage. | ADR-AWS-03 ; AMP en option. |
| 9 | **OpenSearch FGAC** : l'app utilise le master user ; la création d'un utilisateur applicatif least privilege et son mapping de rôles ne sont pas définis. | Trop de privilèges ou échec d'authentification. | AWS-11. |
| 10 | **Politique OpenSearch `Principal:*`** : la condition `aws:SourceVpc` est large ; toute identité du VPC peut tenter l'accès. | Surface d'attaque interne. | AWS-11 ; à restreindre. |
| 11 | **Endpoint public EKS** : `eks_public_access_cidrs` vaut `["0.0.0.0/0"]` par défaut (`variables.tf:95-99`). | Exposition du plan de contrôle. | À restreindre en prod (AWS-13). |
| 12 | **State Terraform** : mots de passe dans le state, `encrypt=true` sans KMS explicite, bucket `tfstate` avec `force_destroy=true` (`s3.tf:42-47`). | Perte/fuite de secrets et d'état. | AWS-13 ; KMS + `force_destroy=false`. |
| 13 | **Redis sans AUTH** : le SG EKS-only protège le réseau, mais tout pod compromis du SG peut lire les refresh tokens/OAuth state. | Élévation de privilèges. | AWS-10. |
| 14 | **File `billing`** : constante déclarée mais aucun `registerQueue`/consommateur dans `apps/`. | Confusion sur le nombre réel de files. | À clarifier (documentation ou suppression). |
| 15 | **Migrations hors transaction de déploiement** : aucun Job/CI ne les exécute. | Schéma obsolète au démarrage. | AWS-8/AWS-13. |
| 16 | **S3 `force_destroy=true`** : suppression du bucket et des objets en cas de `destroy`. | Perte d'assets future. | AWS-13. |

**Questions ouvertes à ne pas trancher dans AWS-0** (décision produit hors périmètre) :
- Le niveau de SLA visé (impacte Multi-AZ, nombre de nœuds, budget).
- La conservation des données / rétention légale (impacte backups PITR, CloudWatch retention).
- Le choix final SES vs fournisseur email tiers (ADR-AWS-02 propose SES, mais la décision produit peut amender).
- Le besoin réel de pièces jointes S3 (AWS-3/4a/4b) et les quotas/tailles autorisés.
- L'opportunité de migrer vers SQS/SNS (AWS-6) après la première bascule.

---

## 9. Annexe — Preuves et méthode

### 9.1 Fichiers lus

**Documentation et cadrage**
- `.opencode/TASKS.md` (section « Migration 100% AWS », AWS-0 à AWS-16).
- `.opencode/context.md`, `.opencode/contexts/tech-stack.md`, `.opencode/contexts/project-context.md`.
- `.opencode/rules/architecture.md`, `.opencode/rules/security.md`, `.opencode/rules/coding-standards.md`.
- `.opencode/docs/rich-domain-model-audit.md` (style d'audit).

**Terraform**
- `infra/terraform/main.tf`, `variables.tf`, `versions.tf`, `backend.tf`, `vpc.tf`.
- `infra/terraform/rds.tf`, `documentdb.tf`, `elasticache.tf`, `opensearch.tf`.
- `infra/terraform/s3.tf`, `ecr.tf`, `eks.tf`, `security-groups.tf`, `outputs.tf`.
- `infra/terraform/README.md`.

**Helm**
- `infra/helm/api/values.yaml`, `templates/deployment.yaml`, `templates/configmap.yaml`, `templates/secret-provider-class.yaml`, `templates/serviceaccount.yaml`.
- `infra/helm/search/values.yaml`, `templates/deployment-api.yaml`, `templates/deployment-worker.yaml`, `templates/secret-provider-class.yaml`, `templates/serviceaccount.yaml`.
- `infra/helm/web/values.yaml`.
- `infra/helm/README.md`.

**CI / Docker**
- `.gitlab-ci.yml`.
- `docker-compose.yml`.
- `docker/prometheus/prometheus.yml`.
- `docker/api/Dockerfile`, `docker/search/Dockerfile`.

**Configuration et code applicatif**
- `apps/api/src/config/configuration.ts`, `env.validation.ts`.
- `apps/api/data-source.ts`.
- `apps/api/src/infra/persistence/persistence.module.ts`.
- `apps/api/src/infra/persistence/mongoose/audit-log.repository.ts`, `schemas/audit-log.schema.ts`.
- `apps/api/src/infra/analytics/typeorm-analytics.service.ts`.
- `apps/api/src/infra/cache/redis-cache.module.ts`, `redis-refresh-token-store.service.ts`, `redis-oauth-state-store.service.ts`.
- `apps/api/src/infra/queue/queue.module.ts`, `bullmq-root-options.ts`, `domain-event.fanout.ts`.
- `apps/api/src/infra/outbox/outbox-relay.processor.ts`.
- `apps/api/src/infra/email/email-sender.factory.ts`, `smtp-email.sender.ts`, `logger-email.sender.ts`.
- `apps/api/src/infra/metrics/prom-client-metrics.collector.ts`.
- `apps/api/src/modules/monitoring/metrics.controller.ts`, `modules/health/health.service.ts`.
- `apps/api/src/app.module.ts`, `main.ts`.
- `apps/api/src/migrations/1700000000007-CreateSearchReaderRole.ts`.
- `apps/api/package.json`, `apps/search/package.json`.
- `apps/search/src/config/search-config.ts`.
- `apps/search/src/app.module.ts`, `src/infra/workers/search-worker.module.ts`.
- `apps/search/src/infra/search/elasticsearch-config.ts`, `elasticsearch.mappings.ts`, `elasticsearch-index.repository.ts`, `elasticsearch-query.repository.ts`.
- `apps/search/src/infra/queue/bull-root-options.ts`.
- `apps/search/src/infra/dedup/mongo-search-dedup.store.ts`.
- `apps/search/src/modules/monitoring/metrics.controller.ts`.
- `packages/shared/src/constants/index.ts`.
- `apps/api/.env.example`, `apps/search/.env.example`, `apps/web/.env.example`.

### 9.2 Commandes et recherches utilisées

- Inventaire des répertoires : `ls infra/terraform`, `ls infra/helm`, `find infra/helm -type f`, `ls apps/api/src/infra`, `ls apps/search/src/infra`.
- Lecture ligne à ligne : `cat -n` / `sed -n` sur les fichiers listés ci-dessus.
- Recherches ciblées : `grep -rn` / `rg` pour `aws_ses`, `aws_secretsmanager`, `aws_cloudwatch`, `terraform`, `helm`, `AWS_REGION`, `AWS_ACCESS_KEY`, `EMAIL_PROVIDER`, `SES_`, `@aws-sdk`, `ObjectStorage`, `attachment`, `term`, `tenantId`, `QUEUES.BILLING`, `rediss`, `REDIS_URI`.
- Vérification d'absence : `grep` global `aws_ses|aws_secretsmanager|aws_cloudwatch|fluent|adot` dans `infra/`, `docker/`, `.gitlab-ci.yml` → **aucune occurrence**.
- Vérification CI : `grep -n "terraform|helm|AWS_|id_tokens|OIDC" .gitlab-ci.yml` → seules les clés statiques et ECR apparaissent ; aucun job Terraform/Helm.

### 9.3 Notes de véracité

- **Aucun `terraform apply`** n'a été exécuté ; les états « existe / partiel / absent » décrivent le **code déclaratif**, pas l'infrastructure réellement déployée.
- **Aucun test runtime** n'a été exécuté pour cet audit (pas de connexion RDS/DocumentDB/Redis/OpenSearch/SES).
- Les affirmations « non vérifié » signalent explicitement ce que l'audit statique ne peut pas prouver.
- **Aucun code runtime n'a été modifié** : seul le présent fichier `.opencode/docs/aws-migration-audit.md` a été créé. Les répertoires `apps/`, `packages/`, `infra/`, `docker/` et `.gitlab-ci.yml` sont inchangés. `.gitignore` porte une modification locale **préexistante**, non liée à AWS-0 et volontairement exclue du commit.
- Aucun secret, token, mot de passe ou valeur sensible n'est reproduit dans ce document ; les références aux `random_password` sont descriptives.
