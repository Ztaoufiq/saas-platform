---
description: Analyse l'architecture événements/queues (Transactional Outbox) du monorepo et répond une à une aux 6 questions structurantes (idempotence, pannes partielles, purge outbox, ordre, métriques, parcours code invoice.paid). Analyse seule, aucune modification de code.
agent: build
---

# Commande `/analyse` — Audit de l'architecture événements / queues

Analyse le **code actuel** du monorepo et réponds **une après l'autre** aux 6
questions de la section « Questions ». Base-toi sur le contexte ci-dessous
(vérifié lors d'une session précédente) **mais re-vérifie toujours dans les
sources réelles** : le code peut avoir évolué. Cite chaque affirmation avec
`fichier:ligne`.

Si un `$ARGUMENTS` est fourni, filtre l'analyse sur les questions qui touchent
ce sujet (ex. `/analyse idempotence`, `/analyse invoice.paid`, `/analyse purge`).

## Cadre

- **Analyse seule** : ne modifie aucun fichier de code. Si tu découvres un
  problème critique, signale-le dans le récapitulatif final et propose une
  entrée dans `.opencode/TASKS.md` (section « 🚨 Sécurité » ou « 📋 À faire »).
- **Langue** : réponse en français, code/identifiants en anglais.
- **Périmètre** :
  - Ports : `apps/api/src/core/application/ports/`
  - Domaine : `apps/api/src/core/domain/` (`domain-event.ts`, `outbox-entry.entity.ts`)
  - Outbox : `apps/api/src/infra/outbox/`
  - Queues : `apps/api/src/infra/queue/`
  - Repos : `apps/api/src/infra/persistence/typeorm/` (`outbox.repository.ts`, `outbox.entity.ts`)
  - Métriques : `apps/api/src/infra/metrics/` et `apps/api/src/core/application/ports/metrics-collector.port.ts`
  - Use cases : `apps/api/src/core/application/use-cases/`
  - Constantes : `packages/shared/src/constants/index.ts` (`QUEUES`), `packages/shared/src/types/billing-events.ts`

---

## Contexte (analyse de référence, session 2026-09-16)

Vue d'ensemble vérifiée à la session précédente — à réutiliser comme socle :

### L'architecture en un schéma

```
Use case (ex. register-user.use-case.ts)
   │
   │  runInTransaction(...)          ← TransactionManager (AsyncLocalStorage)
   │   ├── 1. entité métier créée/updateée en PostgreSQL
   │   └── 2. domainEventPublisher.publish(type, tenantId, payload, correlationId)
   │              │
   │              ▼
   │        OutboxPublisher (outbox-publisher.ts)
   │        → OutboxEntry PENDING dans la table `outbox` (source de vérité DURABLE)
   │
   ▼ (commit ou rollback ENSEMBLE : atomicité totale)
┌────────────────────┐    tick auto-reprogrammé sur la file BullMQ `outbox`
│ OutboxRelayProcessor│ ──────────────────────────────────────────►
│ (outbox-relay.processor.ts)                                     │
│  FOR UPDATE SKIP LOCKED → lit un batch de PENDING               │
└────────────────────┘                                            ▼
   │   reseed correlationId depuis la colonne        BullMqEventFanout (domain-event.fanout.ts)
   │   ─────────────────────────────────────────────►   file `events` (canonique)
                                                        file `n8n` (best-effort)
                                                                              ▼
                                    markProcessed SI `events` a accepté le job
                                    (sinon markRetry → dead-letter FAILED à maxAttempts)
```

### Événements domaine

- **Définition** (`core/domain/domain-event.ts`) : un **fait métier accompli**,
  au passé — `user.registered`, `project.created`, `invoice.paid`,
  `invoice.failed`, `subscription.created/updated/deleted`. Objet :
  `{ type, tenantId, occurredAt, payload, correlationId? }`. `tenantId`
  obligatoire (isolation), payload minimal non sensible.
- **Atomicité** : le use case écrit l'entité ET l'`OutboxEntry` dans la même
  transaction (`register-user.use-case.ts:43-59`, `handle-stripe-webhook.use-case.ts:87-104`)
  via le port `TransactionManager` (`TypeOrmTransactionManager` +
  `TransactionContextStorage`, AsyncLocalStorage). Crash entre les deux =
  aucun événement perdu.
- **Pourquoi** : découplage inter-modules (ESLint interdit les imports entre
  `src/modules/*`), SOLID/O (ajouter un consommateur sans toucher au
  producteur), durabilité + rejeu, faits plutôt qu'ordres.

### Queues BullMQ

6 files (`packages/shared/src/constants/index.ts`) :

| File | Producteur | Consommateur | Rôle | Transaction ? |
|---|---|---|---|---|
| `audit` | `BullMqAuditGateway` | `AuditProcessor` → MongoDB | Journaliser | ❌ hors transaction |
| `email` | `BullMqEmailQueue` | `EmailProcessor` → `EmailSender` | Envoyer emails | ❌ hors transaction |
| `events` | `BullMqEventFanout` (via relay) | `EventsProcessor` | File **canonique** de livraison des événements | — |
| `n8n` | `BullMqEventFanout` (via relay) | `N8nWorkflowProcessor` → `HttpN8nGateway` | Automatisations tenant | — (best-effort) |
| `outbox` | `OutboxRelayProcessor` (tick) | `OutboxRelayProcessor` | Piloter le polling de la table outbox | — |
| `billing` | non utilisé (décision 2026-09-02) | — | Artefact réservé | — |

- **Rôle** : réactivité (ne pas bloquer la requête HTTP), résilience
  (`attempts: 3` + retry BullMQ), scaling (`WORKERS_ENABLED`, process dédié
  `worker.ts`), cohérence (« tout passe par des files », même le relay outbox).
- **Champs transverses** : `tenantId` partout + `correlationId` attaché
  conditionnellement (`audit.gateway.ts:21-26`, `domain-event.fanout.ts:51-53`)
  et reseedé dans les processors (`events.processor.ts:28-54`).

### Points communs événements ⇆ queues (cœur de l'analyse)

1. **Même objectif** : asynchronisme (découplage temporel + spatial producteur/consommateur).
2. **Même contrat de message** : payload JSON + `tenantId` + `correlationId`.
3. **Même architecture en 3 couches** : port `core/` (framework-free) → adaptateur BullMQ `infra/queue/` → composition root. Remplacer Redis par Kafka = ne toucher que les adaptateurs.
4. **Même modèle d'exécution** : workers `WorkerHost`, même squelette (`correlationId` → `runWithCorrelationId` → métriques `recordJobProcessed/Failed`).
5. **Mêmes garanties** : at-least-once (retry / dead-letter), aucun secret dans les payloads.
6. **Ils ne font qu'un au point de jonction** : un événement EST un job de queue (`BullMqEventFanout.publish` mappe le `DomainEvent` vers `events`/`n8n`).

### La différence essentielle

| | Événements | Queues (jobs) |
|---|---|---|
| Nature | Faits métier du passé | Travaux à exécuter |
| Durabilité | PostgreSQL (outbox, atomique) | Redis best-effort |
| Consommateurs | Plusieurs (fan-out) | Un seul worker |
| Garantie | At-least-once par construction | At-least-once best-effort |

---

## Questions

Réponds **dans l'ordre**, une section par question, avec le titre de la
question comme en-tête (`## 1. `, `## 2. `, …).

### 1. « Comment garantis-tu l'idempotence des consommateurs ? »

1. **Outbox (claim de ligne)** : dans `outbox.repository.ts`, analyse
   `findPending(limit, maxAttempts)` — clé du mécanisme : `FOR UPDATE SKIP
   LOCKED` (`setLock('pessimistic_write')` + `setOnLocked('skip_locked')`),
   filtre `status = PENDING` et `attempts < maxAttempts`. Explique pourquoi
   deux pods concurrents ne fan-out jamais la même ligne (le second "skip").
2. **Claim conditionnel** : dans `outbox-relay.processor.ts`, vérifie que
   `markProcessed` n'est appelé qu'**après une livraison prouvée**
   (`deliveredQueues.includes(REFERENCE_QUEUE)`), et que `markRetry`
   incrémente `attempts` sinon. L'idempotence par ligne est donc garantie par
   le verrou + le flag de statut, PAS par une clé métier.
3. **Consommateurs finaux (events / n8n / audit / email)** : y a-t-il une **clé
   d'idempotence** (ex. `jobId` BullMQ dédupliqué, digest payload, stockage
   type/tenantId/payload dans un store) ? Regarde `events.processor.ts`,
   `n8n-workflow.processor.ts`, `audit.processor.ts`, `email.processor.ts` et
   le fanout (`domain-event.fanout.ts`, `JOB_OPTIONS.attempts`). **Point clé** :
   un échec du processor (`throw`) ⇒ BullMQ rejoue le job, et `markProcessed`
   de l'outbox a déjà eu lieu ⇒ **double traitement possible** (at-least-once
   n'est pas idempotent). `EventsProcessor` aujourd'hui se contente de logger
   (peu de risque) ; le vrai risque est `N8nWorkflowProcessor` (un double
   trigger n8n). Conclus : l'idempotence est-elle **garantie par construction**
   ou seulement **tolérée par absence d'effet de bord** ?
4. **Conclusion exigée** : une phrase claire « garantie par construction /
   best-effort / manquante » + fichier:ligne + recommandation si trou.

### 2. « Que se passe-t-il si n8n échoue alors que events réussit ? »

1. **Dans `domain-event.fanout.ts`** : `Promise.allSettled` sur les files
   `events` ET `n8n` ; l'échec d'une queue ne fait pas échouer `publish` et ne
   lève pas d'exception → `PublishResult.deliveredQueues` liste ce qui a
   accepté le job.
2. **Dans `outbox-relay.processor.ts`** : `REFERENCE_QUEUE = QUEUES.EVENTS`
   (file canonique). `markProcessed` est appelé dès que `events` est dans
   `deliveredQueues`, **même si `n8n` manque** (ou est absent du résultat).
3. **Conséquence** : `events` livré, `n8n` jamais replayé pour cette entrée
   (l'outbox passe PROCESSED, exclue de `findPending`) → le workflow n8n est
   **best-effort**, la perte d'un déclenchement n8n est acceptée.
4. **Validation du choix métier** : est-ce cohérent ? (les événements sont le
   contrat principal de la plateforme ; n8n = automatisations tenant non
   critiques ; le tenant peut relancer manuellement via `POST /workflows/:id/trigger`).
   Signale le comportement comme un choix documenté, et note le **cas
   inverse** : si `events` échoue mais `n8n` réussit → `markRetry`, l'entrée est
   rejouée → **double fan-out vers `n8n`** au tick suivant (autre source de
   doublons). Relie cette observation à la question 1.
5. **Conclusion exigée** : « choix métier validé / à reconsidérer » + scenarii
   résumés dans un petit tableau.

### 3. « Y a-t-il un job de purge de la table outbox ? »

1. **Recherche** : grep de `purge`, `delete`, `retention`, `cleanup`,
   `OUTBOX_` dans `app_src_api_src` / `apps/api/src` et sur l'entité
   (`outbox.entity.ts`) et la migration de création de la table outbox
   (`1700000000004-AddOutboxTable`). Y a-t-il une suppression des lignes
   `PROCESSED`/`FAILED` (job cron, TickBullMQ, SQL planifié) ?
2. **Fichier `outbox.repository.ts`** : seules `save`, `findPending`,
   `markProcessed`, `markRetry` — **aucun `deleteByStatus`/`purge`**.
3. **Analyse de croissance** : chaque événement métier laisse une ligne
   permanente. Présente un ordre de grandeur (nb d'événements/jour × période)
   et l'impact (taille table, lenteur `findPending` faute d'index de statut).
4. **Conclusion exigée** : « pas de purge » (ou l'inverse si le code a changé)
   + **recommandation concrète** : job de purge (ex. worker via file `outbox`
   ou cron `@nestjs/schedule`) supprimant `PROCESSED` de plus de X jours + `FAILED`
   de plus de Y jours, à env par `RETENTION_DAYS` ; ajout d'un index
   `(status, processedAt)` si absent. Propose une entrée TASKS si pertinent.

### 4. « Comment gères-tu l'ordre des événements ? »

1. **Lecture** : `outbox.repository.ts:56-57` —
   `orderBy('outbox.createdAt', 'ASC').addOrderBy('outbox.id', 'ASC')` →
   traitement par batch **globalement FIFO** (`createdAt` = timestamp
   d'insertion).
2. **Limites** :
   - La file BullMQ `outbox` ne traite les ticks que **séquentiellement**
     (`process()` puis `enqueueNextTick` avec `delay`), donc pas de
     concurrence de ticks — mais un batch peut avoir jusqu'à
     `OUTBOX_BATCH_SIZE` entrées.
   - **Pas de partitionnement par clé d'agrégat** : deux événements liés
     (ex. `invoice.paid` puis `invoice.failed` sur la même facture) peuvent
     être séparés par d'autres événements, et un `markRetry` d'un événement
     le fait passer **après** des événements postérieurs.
   - Les processors `events`/`n8n` offrent-ils `concurrency: N` ou
     `limiter` ? (vérifie `queue.module.ts` / options BullMQ). Si oui,
     l'ordre exact n'est plus garanti à la consommation.
   - Stripe redéploie parfois plusieurs événements pour la même facture dans
     le même appel webhook → deux entrées outbox successives : ordre conservé
     dans le batch, mais règle-la page selon le reste.
3. **Conclusion exigée** : ordre = **« par batch FIFO, sans garantie globale
   d'ordre par entité/tenant »** (cohérence éventuelle) ; dire si ceci est
   acceptable pour les cas actuels (audit, n8n autonomes) et comment
   l'améliorer si besoin (clé de partition `tenantId + subject` + file par
   tenant, ou `limiter`/`concurrency: 1` par processor).

### 5. « Quelles métriques Prometheus exposes-tu sur l'outbox ? »

1. **Port** : `metrics-collector.port.ts` (9 méthodes) et implémentation
   `prom-client-metrics.collector.ts` (métriques nommées
   `app_bullmq_jobs_processed_total`, `app_bullmq_jobs_failed_total`,
   `app_bullmq_queue_depth`, `app_tenants_total`, `app_users_total`,
   `app_projects_total`, `app_emails_sent_total`, `app_emails_failed_total` +
   `collectDefaultMetrics`).
2. **Ce qu'enregistre le relay** (`outbox-relay.processor.ts`) :
   `recordJobProcessed(QUEUES.OUTBOX, 'completed')` (l.122) et
   `recordJobFailed(QUEUES.OUTBOX, categorizeError(error))` (l.124-127).
   `updateQueueDepth` est-il alimenté pour `outbox` (grep) ? Regarde
   `metrics.module.ts` + `PrometheusController` si présent.
3. **Vide observabilité outbox** : liste ce qui est couvert (processé/échecs
   par catégorie bornée par `categorizeError`) et ce qui **manque** :
   - actuellement aucune métrique sur : volume `PENDING`, volume `FAILED`
     (dead-letter), `attempts` (retries), latence entrée→livraison,
     `markRetry` rate, taille des batches. Relie `updateQueueDepth` si utilisé.
   - `categorizeError` (`prom-client-metrics.collector.ts:114-121`) : 5
     catégories mais aucune adaptation au contexte outbox (les erreurs du
     fanout Redis sont-elles catégorisées ?).
4. **Conclusion exigée** : tableau « couverte / manquante » + recommandations
   de métriques à ajouter (ex. `app_outbox_pending`, `app_outbox_failed`,
   `app_outbox_attempts_histogram`, `app_outbox_delivery_duration_seconds`,
   alerte Grafana sur `FAILED > 0`).
   **Rappel important de la question 1** : `recordJobProcessed(QUEUES.OUTBOX)`
   compte un tick complet (`process()` passé), PAS une entrée livrée — nuance
   à expliciter (une métrique par entrée ne se déduit pas du compteur par tick).

### 6. « Montre-moi le code de bout en bout d'invoice.paid (webhook Stripe → outbox → relay → events/n8n) »

Trace le parcours **complet** en citant les extraits de code réels,
fichier par fichier, dans cet ordre :

1. **Entrée HTTP** : la route webhook (cherche `StripeWebhookGuard` dans
   `modules/billing/`), `rawBody`, contrôle HMAC de la signature.
2. **Use case** : `handle-stripe-webhook.use-case.ts` — `execute()` →
   `verifyWebhook` (`paymentGateway`) → `switch` sur `event.type` →
   `handleInvoicePaid` :
   - recherche de la facture par `stripeInvoiceId` (`invoiceRepository.findByStripeId`),
   - `runInTransaction` (ports `TransactionManager`) : `updateStatus(PAID)` ET
     `domainEventPublisher.publish({ type: INVOICE_PAID, tenantId, payload: { invoiceId, stripeInvoiceId } })`.
   - S'il y a une **idempotence Stripe** (record d'événements déjà traités),
     mentionne-la ; sinon note-le (lié à la question 1 : Stripe rejouant les
     webhooks, deux `invoice.payment_succeeded` identiques re-créeraient une
     entrée outbox).
3. **Outbox** : `OutboxPublisher.publish()` (`outbox-publisher.ts`) — écrit
   l'`OutboxEntry` PENDING + `correlationId` (lu depuis
   `CorrelationContext`) dans la même transaction.
4. **Relay** : `outbox-relay.processor.ts` — tick `outbox` → `findPending` →
   `relayEntry` → reseed ALS `runWithCorrelationId(entry.correlationId)` →
   `fanout.publish(event)`.
5. **Fan-out** : `domain-event.fanout.ts` — `Promise.allSettled` sur
   `eventsQueue.add('invoice.paid', ...)` et `n8nQueue.add('invoice.paid', ...)`
   → `PublishResult` → décision `markProcessed`/`markRetry` dans le relay.
6. **Consommateurs** :
   - `events.processor.ts` : log + métriques (file canonique).
   - `n8n-workflow.processor.ts` : `workflowRepository.findActiveByEventType({ tenantId, eventType: 'invoice.paid' })`
     → `n8nGateway.triggerWorkflow(...)` pour chaque workflow actif du tenant.
7. **Conclusion** : schéma ASCII récapitulatif du parcours + les 4 garanties
   (atomicité, durabilité, at-least-once, fan-out) + points de vigilance
   relevés en cours de route (doublons possibles, ordre, métriques — renvoie
   aux questions 1, 2, 4, 5).

---

## Format de sortie attendu

- **En-tête** : rappel de la mission + date + périmètre analysé.
- **Sections 1 à 6** : `## N. <question>` — réponse directe, preuves
  `fichier:ligne`, extraits de code courts quand utiles.
- **Récapitulatif final** :
  - tableaux **Forces / Points de vigilance / Recommandations** ;
  - verdict par question : ✅ garanti / ⚠️ best-effort / 🔴 manquant ;
  - si un correctif est jugé critique ou important : **proposition d'entrée
    dans `.opencode/TASKS.md`** (titre, gravité, fichiers touchés) sans écrire
    dans le fichier — à proposer à l'utilisateur.
- Reste concis et structuré : tableau/points plutôt que pavés.