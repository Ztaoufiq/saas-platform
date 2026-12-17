# AWS-12 — Observabilité AWS (runbook)

## Cible

- **Production : CloudWatch** (logs, métriques, alarmes, SNS). Décision ADR-AWS-03.
- **Contrat applicatif conservé :** `GET /api/v1/metrics` (Prometheus) reste exposé par l'API.
- **Local uniquement :** Prometheus/Grafana (`infra/monitoring/`, `docker-compose.yml`) ne sont pas déployés en prod.

## Architecture

- **Logs** : log groups CloudWatch par composant (`/${name}/api|search|web|worker`, `infra/terraform/observability.tf`), rétention bornée (`observability_log_retention_days`, défaut 30 j, valeurs CloudWatch validées), chiffrement KMS optionnel (`observability_log_kms_key_arn`).
- **Agent EKS (gated)** : addon managé `amazon-cloudwatch-observability` (CloudWatch agent + Fluent Bit + ADOT), activé par `enable_cloudwatch_observability_addon=true` (défaut `false` jusqu'à cluster réel/AWS-13). IRSA dédié `system:serviceaccount:amazon-cloudwatch:cloudwatch-agent` avec policy AWS managée `CloudWatchAgentServerPolicy`.
- **Métriques custom (EMF)** : l'API émet des logs EMF sur stdout (ingérés par l'agent) quand `CLOUDWATCH_EMF_ENABLED=true` (défaut `false`). Namespace `CLOUDWATCH_METRICS_NAMESPACE` (défaut `saas-platform`). Métriques émises : `app_bullmq_queue_depth` (Count, dim `Queue`) et `app_bullmq_jobs_failed_total` (Count, dims `Queue`,`Error`). Implémentation pure/validée : `apps/api/src/infra/metrics/cloudwatch-emf.ts`, dual-emit dans `PromClientMetricsCollector` (Prometheus inchangé).
- **Alarmes -> SNS** : topic `${local.name}-observability-alerts` (+ subscription email optionnelle `alert_email`, confirmation manuelle). Toutes les alarmes notifient en ALARM et OK.

## Alarmes (seuils par défaut)

| Alarme | Namespace / métrique | Seuil | Notes |
|---|---|---:|---|
| ALB target 5xx | `AWS/ApplicationELB` `HTTPCode_Target_5XX_Count` (Sum/5m) | > 10 | Gated `enable_alb_alarms=false`. Requiert `alb_arn_suffix` + `alb_target_group_arn_suffix` (ALB hors Terraform/ingress). |
| ALB p95 latence | `AWS/ApplicationELB` `TargetResponseTime` (p95/5m, 2/3) | > 1 s | Gated `enable_alb_alarms`. |
| BullMQ queue depth | `${namespace}` `app_bullmq_queue_depth` (Max/5m, 2/2) | > 1000 | 1 alarme par queue (`observability_bullmq_queues`, défaut : audit,email,events,n8n,outbox,search = queues API enregistrées). Requiert `CLOUDWATCH_EMF_ENABLED=true` côté API + monitor `BullMqQueueDepthMonitor`. |
| RDS CPU | `AWS/RDS` `CPUUtilization` (Avg/5m, 2/3) | > 80 % | Dimension `DBInstanceIdentifier`. |
| RDS connections | `AWS/RDS` `DatabaseConnections` (Avg/5m, 2/3) | > 80 | Ajuster selon la classe d'instance. |
| Redis Engine CPU | `AWS/ElastiCache` `EngineCPUUtilization` (Avg/5m, 2/3) | > 70 % | Complète les alarmes AWS-10 (auth failures, rejected/curr connections) qui restent sans action SNS (inchangées). |

`missing data` = `notBreaching` pour éviter le bruit avant activation EMF/ALB ; revoir après mise en prod.

## Réponse aux alertes

- **ALB 5xx** : vérifier santé pods/API (`/api/v1/health`), logs `${name}/api`, erreurs 5xx applicatives, déploiement récent/rollback. Corréler avec RDS/Redis.
- **ALB latence p95** : saturation CPU/mémoire pods, RDS CPU/connections, latence Redis, requêtes lentes (logs structurés Pino + correlation id), pics de trafic.
- **BullMQ queue depth** : consumer/worker arrêté ou en erreur (logs `${name}/worker`/api), taux d'échecs (`app_bullmq_jobs_failed_total`), Redis health, DLQ/outbox relay. Vérifier `WORKERS_ENABLED`/déploiement worker.
- **RDS CPU / connections** : requêtes lentes/verrous, pool (`POSTGRES_POOL_MAX`), fuite de connexions, scaling classe/lecture. Ne pas exposer de secrets ; utiliser IAM/Secrets Manager.
- **Redis Engine CPU** : hot keys, charge BullMQ/cache, taille des payloads, eviction/connections (voir alarmes AWS-10).

## Vérification / exploitation

- Dashboard : `${local.name}-observability` (console CloudWatch).
- Logs : CloudWatch Logs Insights sur les log groups `/saas-monorepo-{env}/{component}`.
- Métriques Prometheus (contrat app) : `GET /api/v1/metrics` (port-forward / scraping local).
- Activer l'EMF en prod : `CLOUDWATCH_EMF_ENABLED=true` + `CLOUDWATCH_METRICS_NAMESPACE` aligné sur `var.cloudwatch_metrics_namespace` (Terraform).

## Limites / hors périmètre

- Aucun `terraform apply`/`helm` exécuté ici (validation statique uniquement) ; addon/ALB alarms gated par défaut.
- ALB non géré par ce Terraform : fournir les ARN suffixes pour activer les alarmes ALB.
- Les alarmes BullMQ dépendent de l'émission EMF (opt-in) et de l'agent ; sans agent/flag, `missing data` = non-breach.
- Pas de dashboards Grafana managés / AMP (choix initial CloudWatch ; réévaluable).
- Pas de modification des alarmes AWS-10 existantes (connexions/auth/rejected Redis) pour éviter un changement de comportement hors périmètre.
