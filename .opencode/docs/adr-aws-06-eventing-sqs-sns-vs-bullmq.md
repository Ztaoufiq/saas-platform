# ADR-AWS-06 — Événementiel AWS : BullMQ/ElastiCache vs SQS/SNS

| Champ | Valeur |
|---|---|
| **Tâche** | AWS-6 — Décision événementielle AWS (ADR + spike SQS/SNS) |
| **Statut** | Décision retenue pour la migration initiale : **conserver BullMQ sur ElastiCache Redis**. Confirme **ADR-AWS-01** ; réévaluable selon les déclencheurs du §7. Document à valider par le pipeline reviewer/tester AWS-6. |
| **Date** | 2026-12-14 |
| **Décideurs** | Équipe plateforme / architecture |
| **Dépendances** | AWS-0 (audit + ADR-AWS-01) |
| **Tâches liées** | AWS-7 (IAM/IRSA), AWS-10 (ElastiCache prod), AWS-12 (observabilité), AWS-14 (émulateur), AWS-15/16 (cutover) |
| **Périmètre** | Analyse et documentation uniquement. **Aucun code applicatif, aucun Terraform/Helm/CI, aucune migration modifiée.** `.opencode/TASKS.md` n'est pas touché. |

---

## 1. Statut

Cet ADR **ne remet pas en cause ADR-AWS-01** (`aws-migration-audit.md` §4.2) : pour la bascule initiale vers une production 100 % AWS, le transport d'événements reste **BullMQ sur ElastiCache Redis (managé AWS)**. SQS/SNS (et EventBridge) sont écartés pour cette phase, sans être exclus durablement : ils font l'objet d'une décision séparée, conditionnée aux déclencheurs mesurables du §7.

Aucune migration d'événementiel n'est réalisée dans AWS-6. Si la décision est un jour inversée, les travaux correspondants seront créés comme **tâches distinctes** (§7).

## 2. Date

2026-12-14.

## 3. Contexte

### 3.1 Ce qui existe réellement dans le dépôt

**Files et producteurs**

- `QUEUES` (`packages/shared/src/constants/index.ts:17-27`) déclare 8 noms : `email`, `audit`, `events`, `billing`, `n8n`, `search`, `outbox`, `search.reconcile`. La constante `billing` est **déclarée mais ni enregistrée ni consommée** (`apps/api/src/infra/queue/queue.module.ts:29-35` n'enregistre pas de queue `billing`) : le nombre réel de files actives est **7** (`audit`, `email`, `events`, `n8n`, `outbox`, `search` côté API/search worker ; `search.reconcile` côté API HTTP search).
- L'API enregistre `audit`, `email`, `events`, `n8n`, `search`, `outbox` (`apps/api/src/infra/queue/queue.module.ts:29-34`). Le service search enregistre `search` dans son worker (`apps/search/src/infra/workers/search-worker.module.ts:60`) et `search.reconcile` dans son processus HTTP (`apps/search/src/modules/search/search.module.ts:50`).
- `OutboxPublisher` (`apps/api/src/infra/outbox/outbox-publisher.ts:36-72`) écrit une `OutboxEntry` PENDING en PostgreSQL via `OUTBOX_REPOSITORY`, en capturant le `correlationId` courant. Le helper framework-free `publishRecordedEvents` (`apps/api/src/core/application/domain-events/publish-recorded-events.ts:8-15`) vide le buffer de l'agrégat vers ce port ; les use cases producteurs l'appellent dans `runInTransaction` (ex. `create-project.use-case.ts:35`, `create-invoice.use-case.ts:24`, `register-user.use-case.ts:42`, `handle-stripe-webhook.use-case.ts:81-169`). L'entité métier et l'entrée outbox sont donc atomiques.

**Relay et livraison**

- `OutboxRelayProcessor` (`apps/api/src/infra/outbox/outbox-relay.processor.ts`) s'auto-planifie un job `outbox-tick` avec `delay = OUTBOX_POLL_INTERVAL_MS` (défaut 5 s, L24-26, L99-103, L204-214). Par tick, il traite un lot (défaut 50) d'entrées PENDING.
- `TypeOrmOutboxRepository.findPending` (`apps/api/src/infra/persistence/typeorm/outbox.repository.ts:111-125`) réserve le lot avec `FOR UPDATE SKIP LOCKED`, trié par `createdAt`/`id` ; `markProcessed`/`markRetry` (L128-153) délèguent les transitions à l'agrégat `OutboxEntry`.
- `OutboxEntry` (`apps/api/src/core/domain/outbox-entry.entity.ts:86-123`) porte `markProcessed` (idempotent), `recordFailure` (incrément de `attempts`, `lastError` borné, `DEAD_LETTER` au seuil — défaut 5, L16) et `isEligible`. Statuts : `PENDING | PROCESSED | FAILED | DEAD_LETTER` (L5-12).
- `REFERENCE_QUEUE = QUEUES.EVENTS` (`outbox-relay.processor.ts:27-29`) : l'entrée est marquée `PROCESSED` uniquement quand la file canonique `events` a **accepté** le job (pas à l'accusé de réception consommateur, et pas sur un succès partiel limité à `n8n`/`search`). Si `events` échoue, l'entrée reste `PENDING`/retry puis `DEAD_LETTER` ; si `events` réussit mais un sink secondaire échoue, l'échec est journalisé et l'entrée est quand même marquée `PROCESSED` (best-effort secondaire).
- `BullMqEventFanout` (`apps/api/src/infra/queue/domain-event.fanout.ts:53-85`) publie vers `events` + `n8n` + `search` via `Promise.allSettled`, avec `attempts: 3` et `removeOnComplete: 100` (L14-17). Le token d'injection est `DOMAIN_EVENT_FANOUT` (L24). Un échec Redis ne fait pas lever d'exception : le relay décide de `markRetry`/`markProcessed` à partir de `deliveredQueues`.

**Consommateurs et sémantique BullMQ utilisée**

- `EventsProcessor`, `N8nWorkflowProcessor`, `OutboxRelayProcessor` tournent dans l'API (`queue.module.ts:37-53`) ; `AuditProcessor`/`EmailProcessor` sont conditionnés par `WORKERS_ENABLED` (défaut `true` = consommation dans l'API HTTP ; `false` = processus dédié `start:worker` via `WorkerModule`, `apps/api/src/config/configuration.ts:96-101`, `apps/api/src/infra/queue/consumer-workers.ts:28-72`, `apps/api/src/infra/workers/worker.module.ts:29-39`) ; `SearchIndexerProcessor` tourne dans le worker search (`search-worker.module.ts:98-101`).
- Job options réellement utilisées : `attempts: 3` (fan-out, audit, email), `delay` pour le tick outbox, `removeOnComplete`, et `upsertJobScheduler` avec `{ every }` pour la réconciliation search (`apps/search/src/infra/reconcile/search-reconcile.processor.ts:132-141`). Aucun usage de `priority`, de `repeat` hérité, de `backoff` explicite ou de job dépendant n'est présent dans le dépôt.
- La connexion BullMQ est construite en `host`/`port` (`apps/api/src/infra/queue/bullmq-root-options.ts:8-14`, équivalent côté search) : un endpoint `rediss://` avec AUTH nécessitera l'évolution prévue en AWS-10.

**Corrélation, idempotence, replay, isolation**

- `correlationId` est un port core framework-free (`CORRELATION_CONTEXT`, `apps/api/src/core/application/ports/correlation-context.ts`), implémenté par ALS (`apps/api/src/infra/correlation/async-local-storage-correlation-context.ts`), persisté dans la table `outbox` (`apps/api/src/migrations/1700000000005-AddOutboxCorrelationId.ts:7-10`), injecté dans les payloads de jobs (fan-out, audit, email) et reseedé par le relay avant fan-out (`outbox-relay.processor.ts:147-154`) puis par les processors.
- Idempotence **partielle** : `markProcessed` est idempotent ; les transitions de domaine sont idempotentes (`Project.rename`, `Invoice.markPaid`, `User.changeRoleBy`, `ProjectAttachment.activate`, …). Côté search, `IndexEventUseCase` (`apps/search/src/core/application/use-cases/index-event.use-case.ts:28-53`) utilise un store Mongo atomique first-wins (`apps/search/src/infra/dedup/mongo-search-dedup.store.ts:25-32`) avec un `eventId` stable dérivé de `tenantId/type/occurredAt` + digest du payload (`apps/search/src/core/domain/search-event-id.ts:9-14`) et un TTL borné. Il n'existe **pas** de dédup équivalente pour `events` ni pour les déclenchements n8n : une redelivery peut rejouer un webhook n8n.
- Replay : aucun mécanisme générique de rejeu d'événements. Les voies existantes sont les lignes `outbox` encore PENDING/DEAD_LETTER (reprise par le relay) et, côté search, `POST /search/reindex` + la réconciliation périodique qui répare les documents manquants ou obsolètes (`apps/search/src/modules/search/search.controller.ts:64-81`, `apps/search/src/infra/reconcile/search-reconcile.processor.ts:29-45`, commentaire « best-effort fan-out gap »).
- Ordre : aucun ordre global garanti. Le lot outbox est trié, mais plusieurs pods peuvent consommer en parallèle et le fan-out est simultané. Il n'existe ni `MessageGroupId`, ni clé de partitionnement d'ordre, ni file FIFO.
- Isolation multi-tenant : chaque événement porte `tenantId` (`apps/api/src/core/domain/domain-event.ts:13-19`), la table `outbox` est indexée sur `tenantId` (`apps/api/src/infra/persistence/typeorm/outbox.entity.ts:10-18`) et les écritures optimistes incluent `{id, tenantId, version}` (`outbox.repository.ts:52-89`). Les consumers n8n/search filtrent par `tenantId`.
- Observabilité : compteurs applicatifs `app_bullmq_jobs_processed_total` / `app_bullmq_jobs_failed_total` et jauge `app_bullmq_queue_depth` portés par `MetricsCollector` (`apps/api/src/infra/metrics/prom-client-metrics.collector.ts:27-44`) ; la jauge de profondeur est exposée par le port mais **aucun producteur runtime n'est câblé** aujourd'hui (elle n'est appelée que dans les specs). Les alarmes CloudWatch sont l'objet d'AWS-12.
- Dev local : `scripts/aws-emulator-env.sh` (AWS-1) fournit l'endpoint HTTPS et le CA pour l'émulateur ; la configuration AWS déclare déjà un placeholder `sqs.queueUrlPrefix` (`apps/api/src/config/aws-config.ts:94-98`, identique côté search), mais **aucun client SQS/SNS n'existe** (`apps/api/src/infra/aws/aws.tokens.ts:9-18` n'expose que S3 et SESv2) et **aucune ressource Terraform SQS/SNS/EventBridge n'est déclarée** dans `infra/terraform`. L'émulateur ne prouve ni IAM, ni sécurité réseau, ni fidélité parfaite des files (cf. cadrage AWS-0/AWS-14).

### 3.2 Propriétés actuelles — synthèse

| Propriété | État actuel |
|---|---|
| Atomicité métier + événement | Garantie par `TransactionManager` + `OutboxEntry` dans la même transaction. |
| Livraison | At-least-once côté outbox ; `PROCESSED` dès acceptation par `events` ; sinks secondaires best-effort. |
| DLQ | Deux niveaux : `DEAD_LETTER` dans l'outbox (seuil `maxAttempts`) et jobs BullMQ en échec (`attempts: 3`). |
| Idempotence / dédup | Partielle : agrégats idempotents + dédup search ; pas de dédup globale events/n8n. |
| Ordre | Aucun ordre global ; pas de FIFO. |
| Replay | Outbox + réindexation/reconciliation search seulement. |
| Corrélation | Port core + ALS + colonne `outbox` + payloads de jobs. |
| Isolation tenant | `tenantId` porté par l'événement et filtré dans les repositories/consommateurs. |
| Coût | Redis déjà requis pour le cache, les refresh tokens et l'OAuth state : supprimer BullMQ ne supprime **pas** ElastiCache. |
| Exploitation | Prometheus local/CloudWatch à compléter (AWS-12) ; pas d'alarme de profondeur de file câblée. |
| Local dev | Redis Docker ; émulateur AWS disponible mais de fidélité variable pour SQS/SNS. |

### 3.3 Pourquoi la question se pose

La cible « production sans service stateful auto-hébergé hors EKS » est remplie par ElastiCache Redis managé (ADR-AWS-01), mais le métier pourrait bénéficier de primitives AWS natives : DLQ/redrive managed, archive/replay EventBridge, découplage fan-out sans Redis dans le chemin d'écriture asynchrone, facturation à l'usage. Ces bénéfices doivent être mis en balance avec le coût de réécriture du relay, des consumers et de la sémantique de corrélation/idempotence, et avec le fait que Redis reste nécessaire ailleurs.

---

## 4. Options comparées

### 4.1 Option A — Conserver BullMQ/ElastiCache Redis (recommandée à court terme)

**Description.** Aucun changement du modèle événementiel : outbox PostgreSQL, `OutboxRelayProcessor`, `BullMqEventFanout`, processors BullMQ existants. AWS-10 rend ElastiCache production-ready (replication group multi-AZ/failover, chiffrement transit/repos, AUTH via Secrets Manager, support `rediss://`). AWS-12 complète la supervision.

**Points forts**
- Zéro réécriture du relay, des 7 files actives, des processors, des tests outbox/fan-out ni de la propagation de corrélation.
- Préserve l'atomicité transactionnelle et le contrat `save(entity)` / `publishRecordedEvents` du Rich Domain Model.
- Réutilise une infrastructure Redis **déjà indispensable** (cache, refresh tokens SHA-256, OAuth state, échange one-time) : le coût fixe ElastiCache est déjà engagé.
- Les primitives réellement utilisées sont couvertes : `attempts`, `delay` (tick outbox), `upsertJobScheduler` (réconciliation search), best-effort `Promise.allSettled`.
- Le délai de migration se limite à la configuration et aux clients (AWS-10), sans risque de double livraison pendant un cutover.

**Points faibles**
- Redis reste un point de contention dans le chemin asynchrone ; la HA ElastiCache devra être correctement dimensionnée (AWS-10).
- Le dead-letter est applicatif (outbox `DEAD_LETTER`) et nécessite une supervision dédiée ; aucun replay générique.
- Pas d'ordre global ni de dédup native pour `events`/n8n : l'idempotence reste une responsabilité métier.
- Observabilité encore incomplète (jauge de profondeur de file non alimentée, alarmes AWS-12 à venir).

### 4.2 Option B — Migrer vers SQS/SNS (ou EventBridge)

**Formes envisageables**
- **SNS + SQS par consommateur** : un topic par type d'événement, une file par sink (`events`, `n8n`, `search`, éventuellement `audit`/`email`), abonnements filtrés par `tenantId`/`type`. Le fan-out devient natif côté AWS.
- **SQS direct** : le relay envoie un message par file consommatrice ; plus simple mais le fan-out reste dans le code applicatif.
- **EventBridge** : bus d'événements + règles vers files/SQS/Lambda ; apporte archive/replay, mais pas d'ordre strict et un modèle opérationnel supplémentaire.

**Impacts concrets si retenu**

| Axe | Impact |
|---|---|
| **Ports / domaine** | Les ports core (`DomainEventPublisher`, `OutboxRepository`, `CORRELATION_CONTEXT`, `AuditGateway`, `EmailQueue`) restent framework-free et peuvent être conservés **conceptuellement**. En revanche, `DomainEventFanout`/`BullMqEventFanout` (`DOMAIN_EVENT_FANOUT`) doit être remplacé par un adaptateur SNS/SQS, et les `@Processor`/`WorkerHost` par des consumers long-polling ou des cibles EventBridge. Le core ne doit pas importer le SDK AWS : nouveaux tokens infra uniquement (`AWS_SQS_CLIENT`/`AWS_SNS_CLIENT` à ajouter à `aws.tokens.ts`, factories dans `infra/aws/`). |
| **Mapping outbox → SNS/SQS** | L'entrée PostgreSQL reste la source de vérité et l'écriture atomique reste inchangée. Le relay publierait `type`, `tenantId`, `occurredAt`, `payload` + attributs `correlationId` (et éventuellement un `eventId` stable). Le mark `PROCESSED` doit être conditionné à l'accusé de réception de la cible canonique équivalente à `events` — pas à une publication best-effort partielle. Nouveaux champs/migrations **non inclus dans AWS-6** à prévoir si l'ID d'événement doit être persisté. |
| **Sémantique BullMQ perdue** | `attempts`+retries → `visibilityTimeout`/`maxReceiveCount` et redrive ; `delay` du tick outbox → EventBridge Scheduler ou tâche périodique équivalente ; `upsertJobScheduler` de `search.reconcile` → règle schedule EventBridge ; `removeOnComplete/removeOnFail` → rétention/purge des files. Aucune primitive « repeated job » BullMQ n'est à reproduire à l'identique, mais chaque équivalent doit être testé. |
| **DLQ** | Redrive policy native par file de consommateur, **en plus** du `DEAD_LETTER` de l'outbox pour les échecs de publication. Deux couches de DLQ à corréler dans les runbooks ; risque de « double mort » (entrée outbox PROCESSED alors que la file consommateur a dead-lettered). |
| **Standard vs FIFO** | Standard : débit élevé, coût inférieur, ordre au mieux, doublons possibles → exige dédup applicative généralisée. FIFO : ordre **par groupe** (`MessageGroupId`, par exemple `tenantId` ou `tenantId:resourceId`) et dédup native fenêtrée, mais débit par groupe et coût supérieurs ; SNS FIFO + SQS FIFO nécessaires pour un fan-out ordonné. EventBridge ne fournit pas d'ordre strict. **Aucun besoin d'ordre global n'est démontré aujourd'hui** : Standard serait le point de départ si une migration était décidée. |
| **Idempotence / dédup** | Étendre le principe `searchEventId` à tous les événements (clé stable `tenantId/type/occurredAt/payload`) et rendre `events`/n8n/audit/email idempotents. Le store Mongo de dédup search ne couvre que le search. Sans cela, le passage d'un at-least-once (déjà actuel) à SQS at-least-once n'améliore rien. |
| **Replay** | Bénéfice réel d'EventBridge (archive/replay) ; SQS/SNS seuls n'offrent pas de rejeu historique. Un rejeu doit être **sélectif et sûr** : rejouer `invoice.paid` ou un webhook n8n peut avoir des effets de bord non idempotents. Le mécanisme actuel (outbox + `POST /search/reindex`) reste à conserver. |
| **Corrélation** | `correlationId` doit devenir un attribut de message SQS/SNS (ou champ `detail` EventBridge) et être relu/reseedé par chaque consumer. Le port `CorrelationContext` reste inchangé ; seuls les adaptateurs changent. |
| **Coût** | ElastiCache reste payant pour cache/auth : le gain n'est pas « supprimer Redis », seulement « déplacer les files ». SQS/SNS/EventBridge sont facturés à la requête/au volume, FIFO et archive/replay plus cher. À chiffrer dans un spike dédié (débit, nombre de messages, coût des alarms CloudWatch). |
| **Observabilité** | Remplacer les métriques `app_bullmq_*` par des métriques CloudWatch SQS/SNS (profondeur, âge du plus vieux message, DLQ, throttling) et adapter AWS-12/AWS-15. Le contrat `/api/v1/metrics` (ADR-AWS-03) peut rester, mais les collecteurs changent. |
| **Multi-tenant** | Conserver `tenantId` dans le payload **et** comme attribut de routage ; ne pas inférer le tenant depuis le nom de topic/file. Aucun abonnement « wildcard » inter-tenant ne doit être introduit. |
| **IAM / infra** | Nouvelles ressources Terraform (queues, topics, redrive, chiffrement KMS, politiques least privilege via IRSA/AWS-7) et valeurs Helm ; `terraform plan` et `helm template` à rejouer (AWS-13). |
| **Local dev** | `AWS_SQS_QUEUE_URL_PREFIX` existe déjà comme placeholder, mais créer files/topics dans l'émulateur ne prouve ni IAM, ni order, ni comportement DLQ réel (AWS-14, fidélité variable). |

### 4.3 Synthèse

| Critère | A — BullMQ/ElastiCache | B — SQS/SNS/EventBridge |
|---|---|---|
| Atomicité outbox | Déjà livrée et testée | Préservable, mais relay à réécrire |
| Effort de migration | Faible (config/TLS/AUTH) | Élevé (relay + consumers + infra + tests) |
| DLQ | Applicative (2 niveaux) | Native (2 niveaux à corréler) |
| Dédup | Partielle (search seulement) | À généraliser obligatoirement |
| Ordre | Aucun ordre global | Standard = idem ; FIFO = par groupe seulement |
| Replay | Outbox + reindex search | EventBridge = réel, mais effets de bord à maîtriser |
| Coût | Fixe ElastiCache déjà nécessaire | Variable + FIFO/archive ; Redis reste payant |
| Exploitation | Métriques applicatives à compléter | Métriques AWS natives + runbook à refaire |
| Local dev | Redis Docker connu | Émulateur non probant pour IAM/DLQ |
| Risque de cutover | Faible | Élevé (double-run, rejeu, rollback) |

---

## 5. Décision

**Option A est retenue pour la migration initiale.** BullMQ reste sur ElastiCache Redis ; l'outbox transactionnelle, le fan-out `events`/`n8n`/`search`, le mark `PROCESSED` sur `events`, les DLQ applicatives et la corrélation existante sont conservés tels quels. Cette décision **confirme ADR-AWS-01** et ne modifie aucun fichier applicatif ou d'infrastructure.

SQS/SNS et EventBridge ne sont **pas adoptés** dans AWS-6. Ils restent une évolution possible, évaluée séparément sur la base de mesures et de besoins explicites (§7). En particulier, le fait que Redis soit déjà requis par le cache et l'état auth rend le scénario « remplacer Redis par SQS » économiquement faux à court terme.

## 6. Conséquences

**Positives**
- Aucune réécriture du relay, des processors ou des tests outbox/fan-out : la migration AWS-10 reste une évolution de configuration/infrastructure.
- Le Rich Domain Model et la Clean Architecture restent intacts : les ports core ne changent pas, aucun SDK AWS n'entre dans `core/`.
- Le risque de double livraison ou de perte pendant un cutover d'événementiel est évité.
- Le travail de supervision peut se concentrer sur AWS-12 (alarms, profondeur de file, dead-letter outbox) sans changer de modèle.

**Négatives / risques acceptés**
- Redis reste sur le chemin critique asynchrone et pour l'état auth : la HA ElastiCache (AWS-10) est un prérequis de production, pas une option.
- Le dead-letter outbox et les doublons events/n8n demandent une supervision et des invariants métier ; ils ne sont pas offerts par une primitive managée.
- Pas de replay d'événements générique : seul le reindex/search et les entrées outbox non PROCESSED permettent une reprise.
- L'absence d'ordre global est acceptée tant qu'aucun cas métier ne l'exige ; si un besoin d'ordre par ressource apparaît, la solution sera d'abord cherchée côté domaine/idempotence avant d'envisager FIFO.

**Non-décisions**
- Aucun choix n'est fait sur un éventuel bus EventBridge, sur SNS FIFO, ni sur la suppression de la constante `billing` non enregistrée (à clarifier dans une tâche documentaire séparée).
- Aucune ressource SQS/SNS n'est créée ; aucun client SDK supplémentaire n'est ajouté.
- Aucun secret ni valeur d'environnement sensible n'est introduit.

## 7. Plan / next steps

1. **AWS-10 reste la prochaine étape de l'événementiel** : replication group multi-AZ/failover, chiffrement transit/repos, AUTH via Secrets Manager, support `rediss://` dans `buildBullRootOptions` et le cache/redis store.
2. **Mesurer avant de décider** (dans AWS-12) : profondeur des files (alimenter réellement `updateQueueDepth`), taux d'entrées `DEAD_LETTER`, tentatives moyennes du relay, taux de doublons search (`duplicate`), incidents de double déclenchement n8n, coût ElastiCache vs estimation SQS/SNS au débit observé.
3. **Définir les invariants d'un éventuel futur bus** : enveloppe d'événement versionnée, `eventId` stable partagé, `tenantId` + `correlationId` en attributs, consommateurs idempotents, politique de rejeu sélectif (jamais de rejeu global d'effets de bord).
4. **Déclencheurs de réévaluation** (au moins l'un, mesuré et documenté) :
   - saturation durable des files ou taux de `DEAD_LETTER` inacceptable après AWS-10 ;
   - besoin métier de replay/audit centralisé que l'outbox + reindex ne couvre pas ;
   - fort scaling divergent d'un consommateur (ex. search/n8n) justifiant un fan-out managé ;
   - exigence d'ordre par ressource non satisfaisable par l'idempotence ;
   - arbitrage coût démontrant un gain malgré la conservation de Redis pour cache/auth.
5. **Si la décision est inversée**, créer des tâches séparées (aucune n'est incluse ici) :
   - Terraform SQS/SNS/EventBridge, KMS, redrive/DLQ, IAM least-privilege via AWS-7, Helm/CI AWS-13 ;
   - clients `@aws-sdk/client-sqs`/`client-sns` + tokens infra + configuration des URLs de files (le placeholder `sqs.queueUrlPrefix` existe déjà) ;
   - remplacement de `BullMqEventFanout` par un adaptateur SNS/SQS **sans toucher aux ports core**, mapping outbox ↔ message et condition de mark `PROCESSED` ;
   - réécriture des consumers (audit/email/events/n8n/search/réconciliation) et de la planification périodique ;
   - corrélation, métriques CloudWatch, runbooks, smoke émulateur AWS-14, double-run/cutover/rollback AWS-15/16 ;
   - migration des tests existants (outbox, fan-out, processors) et validation multi-tenant retracée.
6. **AWS-13/14/15/16 restent inchangés** par cet ADR : aucune dépendance nouvelle n'est introduite dans leur périmètre du seul fait d'AWS-6.

---

## 8. Annexe — preuves statiques vérifiées

Fichiers lus pour cet ADR (aucun modifié) :

- `.opencode/TASKS.md` (cadrage AWS, AWS-0, AWS-6), `.opencode/context.md`, `.opencode/rules/architecture.md`.
- `.opencode/docs/aws-migration-audit.md` (§3.9, §3.10, §4.1, §4.2 ADR-AWS-01, §5, §6, §8).
- `packages/shared/src/constants/index.ts`, `packages/shared/src/config/aws.ts`.
- API : `core/domain/{domain-event,outbox-entry.entity}.ts`, `core/application/{ports/domain-event-publisher,ports/outbox.repository,ports/correlation-context,domain-events/publish-recorded-events}.ts`, `core/application/use-cases/{create-project,create-invoice,register-user,handle-stripe-webhook}.use-case.ts`, `infra/outbox/{outbox-publisher,outbox-relay.processor}.ts`, `infra/queue/{queue.module,domain-event.fanout,consumer-workers,bullmq-root-options,audit.gateway,email.queue,audit.processor,email.processor,events.processor,n8n-workflow.processor}.ts`, `infra/workers/worker.module.ts`, `infra/correlation/async-local-storage-correlation-context.ts`, `infra/persistence/typeorm/outbox.{entity,repository}.ts`, `infra/metrics/prom-client-metrics.collector.ts`, `migrations/170000000000{4,5}-*.ts`, `config/aws-config.ts`, `infra/aws/aws.tokens.ts`.
- Search : `app.module.ts`, `modules/search/{search.module,search.controller}.ts`, `infra/workers/search-worker.module.ts`, `infra/queue/search-indexer.processor.ts`, `infra/reconcile/search-reconcile.processor.ts`, `infra/dedup/mongo-search-dedup.store.ts`, `core/domain/search-event-id.ts`, `core/application/use-cases/index-event.use-case.ts`, `config/aws-config.ts`.

Vérifications d'absence : aucune ressource `aws_sqs|aws_sns|aws_cloudwatchevents` dans `infra/terraform`, aucun client SQS/SNS dans `apps/api/src/infra/aws/aws.tokens.ts`, aucun `registerQueue` pour `billing`. Aucun test runtime, `terraform plan` ou déploiement n'a été exécuté : l'analyse est strictement statique.
