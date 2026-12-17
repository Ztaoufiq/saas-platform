# Scénario — AWS-12 Observabilité CloudWatch (prod)

## Objectif

Valider l'observabilité prod cible CloudWatch (ADR-AWS-03) : alarmes/SNS/dashboard/log groups Terraform, émission EMF optionnelle côté API pour la profondeur des files BullMQ, sans casser les défauts dev/local ni le contrat Prometheus.

## Périmètre

- `infra/terraform/observability.tf` : log groups (`/name/{api,search,web,worker}`), rétention bornée, SNS + email optionnel, alarmes (ALB 5xx/p95 gated, BullMQ depth par queue, RDS CPU/connections, ElastiCache EngineCPU), dashboard, addon EKS `amazon-cloudwatch-observability` gated + IRSA dédié.
- `infra/terraform/irsa.tf` : hook IRSA CloudWatch API (désactivé par défaut) scopé aux log groups/namespace.
- API : `cloudwatch-emf.ts` (builder pur), dual-emit dans `PromClientMetricsCollector` quand `CLOUDWATCH_EMF_ENABLED=true` (défaut `false`), monitor périodique `BullMqQueueDepthMonitor` (`waiting+active+delayed`, best-effort, sans mutation de jobs) pour les files `audit,email,events,n8n,outbox,search`.
- Config : `CLOUDWATCH_EMF_ENABLED` / `CLOUDWATCH_METRICS_NAMESPACE` (défaut `saas-platform`).

## Cas nominaux

1. **Défaut dev/local** : `CLOUDWATCH_EMF_ENABLED` absent/false → aucun log EMF émis, `/api/v1/metrics` Prometheus inchangé.
2. **EMF activé** : `CLOUDWATCH_EMF_ENABLED=true` → `updateQueueDepth` et `recordJobFailed` émettent une ligne JSON EMF (namespace/dimensions `Queue`/`Error`) sur stdout ; l'échec d'émission ne lève pas.
3. **Monitor BullMQ** : au démarrage du module queue, un échantillon est pris puis toutes les 15 s ; la profondeur = `waiting+active+delayed` par queue ; erreur Redis/queue isolée (warn) sans throw.
4. **Terraform (statique)** : alarmes ALB créées uniquement si `enable_alb_alarms=true` et suffixes non vides (préconditions) ; addon EKS/IRSA cloudwatch agent créés uniquement si `enable_cloudwatch_observability_addon=true` ; aucune valeur sensible en clair.

## Cas d'erreur / sûreté

- Namespace EMF vide/invalide → émission ignorée (warn), métriques Prometheus conservées.
- Profondeur de file non lisible sur une queue → autres queues toujours échantillonnées.
- `treat_missing_data=notBreaching` sur alarmes (pas de bruit avant activation agent/EMF).

## Non-régression

- Constructeur `PromClientMetricsCollector` inchangé (DI existante OK).
- Worker dédié n'expose pas `/metrics` et ne porte pas le monitor (l'API le porte) ; profondeur = propriété Redis, pas du consommateur.
- Alarmes Redis AWS-10 existantes inchangées (pas d'action SNS ajoutée).

## Validation exécutée

- `npx jest --runTestsByPath src/infra/metrics/cloudwatch-emf.spec.ts src/infra/metrics/prom-client-metrics.collector.spec.ts src/infra/queue/bullmq-queue-depth.monitor.spec.ts src/infra/queue/queue.module.spec.ts --runInBand --silent` (API)
- `npm run typecheck -w @saas/api`
- `npm run lint -w @saas/api` (0 erreur, 21 warnings préexistants)
- `npx jest --silent` (API) : 121 suites / 918 tests PASS (rapport tester)

## Limites

- `terraform validate/plan` et déploiement addon non exécutés (binaire/cluster absents).
- Pas de validation réelle CloudWatch/SNS/agent EKS (statique + unit only).
- L'émission EMF réelle dépend de l'agent/addon et du flag env en prod.
