# Scénarios de test

Chaque scénario suit le format :

- **Contexte** : prérequis et état initial.
- **Étapes** : actions à exécuter.
- **Attendu** : résultats vérifiables.
- **Commandes** : commandes à lancer.

## Liste

| Scénario | Fichier | Cible |
|---|---|---|
| Création d'un tenant | `tenant-create.md` | API (unit + e2e) |
| Isolation multi-tenant | `tenant-isolation.md` | API (e2e) |
| Flux OAuth2 | `oauth2-flow.md` | API + Web |
| File d'audit | `audit-queue.md` | API (BullMQ) |
| Événements domaine | `domain-events.md` | API (unit + e2e) |
| Outbox transactionnelle | `outbox-transactional.md` | API (unit + e2e) |
| Atomicité entité + outbox | `outbox-atomicity.md` | API (unit + e2e) |
| Pagination curseur (isolation) | `cursor-pagination-isolation.md` | API (unit + e2e) |
| Projects CRUD | `projects-crud.md` | API (unit + e2e) |
| Projects web (frontend) | `projects-web.md` | Web (e2e UI) |
| Config CORS | `config-cors.md` | API (bootstrap) |
| Garde OAuth2 non configuré | `oauth2-not-configured-503.md` | API (unit + e2e) |
| Workflows n8n (CRUD, trigger, webhook, RBAC, SSRF) | `n8n-workflows.md` | API (unit + e2e) |
| Distributed tracing (corrélation ID dans BullMQ) | `distributed-tracing-correlation-id.md` | API (unit) |
| Extraction Facturation (Option A : bounded context dans le monolithe) | `billing-extraction-option-a.md` | API + packages/shared |
| API Gateway (consolidation du BFF Next.js comme edge naturel) | `api-gateway-bff-consolidation.md` | Web (BFF route handlers, Vitest) |
| Résolution tenant sûre (anti-fusion / anti-squatting) | `tenant-resolution-security.md` | API (unit + e2e) |
| Vérification du paramètre OAuth `state` (anti login-CSRF) | `oauth-state-csrf.md` | API (unit + e2e) |
| `TenantGuard` **fail-closed** sans `request.user` (anti fail-open) | `tenant-guard-fail-closed.md` | API (unit + e2e) |
| Validation du **format uuid v4** du header `x-tenant-id` (anti header malformé) | `tenant-header-format-validation.md` | API (unit + e2e) |
| Login OAuth2 : **API inaccessible** → message d'erreur clair (anti attente infinie) | `oauth-login-api-unreachable.md` | Web (Vitest, composant client) |
| Rich Domain Model (socle `AggregateRoot` + entités `Workflow`, `OutboxEntry`, `Invoice`, `Subscription`) | `rich-domain-model.md` | API (unit) |
| Pièces jointes projet AWS-4a (domaine/persistance/use cases, S3 mocké) | `project-attachments-aws-4a.md` | API (unit) |
| Pièces jointes projet AWS-4b (API/BFF, confirmation, cleanup, isolation) | `project-attachments-aws-4b.md` | API (unit + e2e) + Web (Vitest) |
| ElastiCache Redis AWS-10 (replication group HA, TLS/AUTH, options BullMQ/cache) | `elasticache-redis-aws-10.md` | API + search (unit) + Terraform |
| OpenSearch AWS-11 (HA, TLS/CA, least privilege, templates/ISM, isolation tenant) | `opensearch-aws-11.md` | Search (unit) + Terraform |
| Observabilité AWS-12 (CloudWatch logs/alarmes/SNS, EMF BullMQ, dashboard, addon gated) | `observability-aws-12.md` | API (unit) + Terraform |
| Finalisation Terraform/Helm/CI AWS-13 (OIDC GitLab, protections stateful, migration job, smoke) | `aws-13-terraform-helm-ci.md` | Terraform + Helm + CI (validation statique) |
