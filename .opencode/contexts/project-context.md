# Contexte projet

## Vision

Plateforme **SaaS multi-tenant** : chaque organisation (tenant) possède ses
utilisateurs, données et paramètres, isolés des autres tenants.

## Domaines

- **Tenants** : création et résolution d'un tenant (par `id` ou `slug`).
  Entité **immuable** (`Tenant`, identity-like), VO `EmailDomain`, Domain Service
  `TenantResolver` anti-fusion (domaine-first, join slug strictement intra-domaine,
  anonymes jamais fusionnés, suffixe borné) ; port `save(entity)` insert-only.
- **Utilisateurs** : membres d'un tenant, avec un rôle
  (`owner`, `admin`, `member`). RBAC porté par l'agrégat `User`
  (`changeRoleBy`, `assertCanBeRemovedBy`/`assertCanBeInvitedBy`) ; invariant
  **au moins un owner par tenant** (Domain Service `UserRolePolicy`).
- **Authentification** : OAuth2 externe + JWT ; le `tenantId` est embarqué
  dans le JWT et vérifié par `TenantGuard` (logique partagée dans
  `packages/shared-auth`) ; refresh token rotation one-time (opaque, SHA-256).
- **Audit** : journalisation des actions (documents MongoDB) enregistrées via
  la file Redis (BullMQ).
- **Événements domaine** : `user.registered`, `project.created`,
  `invoice.created`, `invoice.paid`, `subscription.created` — publiés de
  façon **durable** via le pattern **Transactional Outbox** (atomicité totale
  avec l'entité métier, fan-out `events` + `n8n`).
- **Projects** : CRUD, slug unique par tenant, audit. Agrégat riche
  (`Project.open` → `project.created`, transitions idempotentes, `save(entity)`
  optimiste `PROJECT.CONFLICT`, unicité de slug via `23505`).
- **Stockage objet** (socle AWS-3) : port `ObjectStorage` tenant/projet-scopé,
  clés `tenants/<tenantId>/projects/<projectId>/<attachmentId>` construites
  serveur, presign PUT/GET TTL court, checksum SHA-256, SSE AES256.
- **Pièces jointes projet** (AWS-4a/4b) : `ProjectAttachment`
  (`PENDING|ACTIVE`) tenant+projet-scopé, clé via port `ObjectStorage`
  (jamais client), vérification d'appartenance projet, presign→PENDING puis
  confirmation `head`→ACTIVE (idempotente), delete S3+DB et cleanup des
  orphelins. Routes `/projects/:projectId/attachments` (JWT+Tenant+RBAC
  explicite) + BFF Next.js ; `objectKey`/`upload.key` jamais exposés.
- **Facturation** : entités `Invoice`/`Subscription`, webhook Stripe (guard
  HMAC), événements de facturation.
- **Analytics** : métriques tenant / overview plateforme (sécurité SEC-4 :
  **réservé aux administrateurs plateforme** via `PlatformAdminGuard` +
  allowlist `PLATFORM_ADMIN_EMAILS`, plus de RBAC tenant owner/admin sur cet
  endpoint) / activity / trends — SQL + agrégation MongoDB.
- **n8n** : workflows d'automatisation configurés par tenant (`Workflow`),
  déclenchés par les événements domaine via la file `n8n`, webhook callback
  (guard fail-closed, SSRF-safe).
- **Monitoring** : métriques Prometheus (HTTP, BullMQ, business, health).
- **Observabilité distribuée** : correlation IDs propagés dans les jobs
  BullMQ et persistés dans la table `outbox` (colonne `correlationId`), via
  le port `CorrelationContext` (core/) et une implémentation AsyncLocalStorage
  (infra/) — source de vérité du traçage traversant la chaîne HTTP → outbox →
  relay → workers.

## Contraintes métier

- Un slug de tenant est unique.
- Un utilisateur appartient à un seul tenant (email unique par tenant).
- Un slug de projet est unique **par tenant**.
- Un tenant conserve **au moins un owner** (invariant `UserRolePolicy`).
- L'isolation inter-tenants est une exigence de sécurité non négociable
  (filtrage `tenantId` obligatoire dans tous les repositories).

## Objectif d'architecture

Démontrer une base solide Clean Architecture + SOLID, prête à accueillir de
nouveaux domaines en suivant les mêmes patterns (ports `core/`, adaptateurs
`infra/`, composition roots `modules/`, événements via outbox transactionnel).
