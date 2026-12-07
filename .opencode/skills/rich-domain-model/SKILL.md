---
name: rich-domain-model
description: Guide la migration Anemic -> Rich Domain Model (DDD tactique) dans ce monorepo. Utiliser pour concevoir ou migrer une entité de domaine (agrégat, value object, invariant, événement domaine) en respectant la Clean Architecture, l'outbox transactionnel et l'isolation multi-tenant.
---

# Rich Domain Model (DDD tactique)

## Objectif

Migrer une entité **anémique** (données sans comportement) vers un **modèle de domaine riche** où
l'entité porte ses comportements, ses invariants et l'émission de ses événements, sans casser
l'existant (migration incrémentale, une entité à la fois).

> Références normatives du repo : `rules/architecture.md` (section « Rich Domain Model / DDD tactique »)
> et `rules/conventions.md` §11 (patron détaillé + exemples avant/après).
> Livrables d'analyse : `.opencode/docs/rich-domain-model-audit.md` (RDM-1) et
> `.opencode/docs/rich-domain-model-migration-plan.md` (RDM-2).

## Quand l'utiliser

- Ajout d'un nouveau domaine métier (`core/domain` + use cases + repo).
- Migration d'une entité existante encore anémique (logique métier dans les use cases/repos).
- Revue d'un agrégat pour vérifier invariants, événements et frontières de transaction.

## Concepts (à appliquer tels quels)

| Concept | Définition (dans ce repo) | Règle |
|---|---|---|
| **Rich Domain Model** | Le comportement métier vit dans le domaine, pas dans les services procéduraux. | Use case = orchestration ; entité = règles. |
| **Aggregate / AggregateRoot** | Racine de cohérence transactionnelle ; étend `AggregateRoot` (`core/domain/aggregate-root.ts`). | Constructeur privé, identité immuable, état muté par méthodes. |
| **Invariant** | Règle qui doit TOUJOURS être vraie. | Levée dans l'entité (`DomainError` à code stable, ex. `INVOICE.INVALID`, `User.FORBIDDEN`). Jamais dans le controller. |
| **Value Object (VO)** | Valeur immuable définie par son contenu, auto-validante. | Seulement quand un invariant le justifie (pas de VO superflu). Ex. `EmailDomain` (tenant), `SearchResourceType`/`SearchQuery` (search). |
| **Domain Event** | Fait métier passé, immuable. | `DomainEvent { type, tenantId, occurredAt, payload, correlationId? }`. `tenantId` obligatoire, payload minimal non sensible. |
| **Domain Service** | Règle métier pure portant sur PLUSIEURS agrégats/entités. | Fonction/classe sans I/O dans `core/domain/` (ex. `UserRolePolicy` ≥ 1 owner/tenant, `TenantResolver` anti-fusion). |

## Frontières non négociables

- `core/` **framework-free** : aucun import NestJS / TypeORM / Mongoose / BullMQ / client ES.
- **Multi-tenant** : `tenantId` porté par l'agrégat et filtré sur TOUTE lecture/écriture (`where { id, tenantId }`).
- **Outbox transactionnel** : persistance métier + outbox dans la **même** `runInTransaction` ; le publish (BullMQ/Redis) reste **hors** transaction.
- **Aucune dépendance circulaire** : l'entité ne connaît pas les repositories.

## Patron d'agrégat (checklist)

1. **Constructeur privé** + champs d'identité `readonly` (`id`, `tenantId`, `createdAt`).
2. **`static create(...)`** = réhydratation/factory canonique, **SANS événement**, tolérante (`id?`, `version` par défaut) pour ne pas casser les tests/mappers existants.
3. **Factory métier de création** (`register()`/`open()`/`subscribe()`…) = seule à émettre l'événement de création via `record(...)`.
4. **Transitions** = méthodes métier **idempotentes** (no-op si déjà dans l'état cible, pas de bump `updatedAt` inutile). Elles protègent les invariants et émettent un événement seulement si l'état change réellement.
5. **Pas d'événement hors catalogue** : réutiliser `DOMAIN_EVENT_TYPES` / le catalogue partagé (`@saas/shared` pour billing). Ne pas inventer un type si le catalogue n'en prévoit pas (ex. `cancel` invoice sans event).
6. **`pullDomainEvents()`** vide le buffer — flusher les événements collectés sur l'**instance mutée**, pas sur l'instance rehydratée retournée par `save()`.

## Contrat repository : `save(entity)`

- `save(entity): Promise<Entity>` remplace les mutations ad hoc (`create/updateStatus/toggleActive/...`).
- **Insert** quand `version === 0` → persiste `version = 1`.
- **Update optimiste** sinon : `UPDATE ... WHERE id=:id AND tenantId=:tenantId AND version=:version` puis `version+1` ; si `affected === 0` → `ConflictError('<ENTITY>', 'modification concurrente détectée')` (fail-closed, ne fuit pas l'existence).
- **Reload tenant-scopé** après écriture ; `NotFoundError` si absent.
- Mapper les violations d'unicité (ex. `23505`) en `ConflictError` métier ; préserver le driver error en `cause` quand le use case doit détecter la race (`isUniqueViolation`).
- Toute requête filtre par `tenantId` (y compris l'update). Exception documentée : lookup non tenant-scopé justifié (ex. `findByStripeId` pour webhook) + commentaire.
- AUCUNE logique métier dans le repository.

## Patron de use case

```
charger (tenant-scoped) → muter via l'agrégat/VO/domain service
  → save(entity) → publishRecordedEvents(instanceMutée) DANS runInTransaction
  → effets de bord asynchrones (audit/email BullMQ) HORS transaction
```

- `publishRecordedEvents(aggregate, publisher)` flush le buffer dans la même transaction que la persistance.
- Ne publier que si l'agrégat émet réellement des événements (un workflow toggle n'émet rien).
- Les réponses HTTP sont **projetées** (DTO/mapper) : jamais exposer `version`/`domainEvents` (garder `updatedAt` seulement s'il fait déjà partie du contrat public).

## Démarche de migration (appliquée sur ce repo)

1. **RDM-0 Audit** — inventorier entités/use cases/repos/invariants/événements/tests (aucun code, pas de livrable `.md`).
2. **RDM-1 Rapport** — classifier anémique/riche, cartographier dépendances et risques. Livrable : `.opencode/docs/rich-domain-model-audit.md`. Gate validation.
3. **RDM-2 Plan** — ordre (simple → complexe), patron cible, arbitrages (collecte events + flush outbox en tx). Livrable : `.opencode/docs/rich-domain-model-migration-plan.md`. Gate validation.
4. **RDM-3 Socle** — `AggregateRoot` framework-free (`record`/`pullDomainEvents`).
5. **Migrer une entité à la fois** (codegen → reviewer → tester → commit par couche) : domaine (entité/VO/domain service + spec) → port → use case(s) → persistence (save optimiste + migration) → module/mapper (projection) → tests/e2e.
6. **Vérifier** : `npm test -w @saas/api` (ou `-w @saas/search`), typecheck, lint ; e2e si DB dispo.
7. **Doc & suivi** : mettre à jour `rules/`, `.opencode/context.md`, `.opencode/cheatsheet.md`, `.opencode/TASKS.md` (cocher, journal, stats).

Ordre exécuté (du plus simple au plus couplé) : `Workflow` → `OutboxEntry` → `Invoice`+`Subscription` (billing) → `User` → `Project` → `Tenant` → `SearchDocument` (search).

## Exemples réels (ce repo)

| Élément | Fichier (référence) |
|---|---|
| Socle agrégat | `apps/api/src/core/domain/aggregate-root.ts` |
| Agrégat + transitions idempotentes | `apps/api/src/core/domain/workflow.entity.ts`, `project.entity.ts` |
| Agrégat + invariants + events | `apps/api/src/core/domain/invoice.entity.ts`, `subscription.entity.ts` |
| Agrégat + RBAC dans l'entité | `apps/api/src/core/domain/user.entity.ts` |
| Entité immuable (identity-like) | `apps/api/src/core/domain/tenant.entity.ts` |
| Value Objects | `apps/api/src/core/domain/email-domain.ts` ; `apps/search/src/core/domain/search-resource-type.ts`, `search-query.ts` |
| Domain Service (multi-entités) | `apps/api/src/core/domain/user-role-policy.ts`, `tenant-resolver.ts` |
| Flush outbox | `apps/api/src/core/application/domain-events/publish-recorded-events.ts` |
| Repo `save` optimiste (tenant-scoped) | `apps/api/src/infra/persistence/typeorm/*.repository.ts` |
| Document de recherche enrichi (read-model, **sans** `AggregateRoot`/version/events) | `apps/search/src/core/domain/search-document.entity.ts` (`isNewerThan`) |

## Pièges à éviter

- Émettre un événement depuis `create()` (réhydratation) → doublons au rechargement.
- Oublier le `tenantId` dans le `WHERE` du save optimiste → fuite cross-tenant.
- Publier BullMQ dans la transaction → effets de bord non atomiques.
- Flusher les events sur l'objet retourné par `save()` (buffer déjà vidé) → perte d'événements.
- Ajouter des VOs/abstractions « au cas où » sans invariant réel.
- Remplacer une garde de sécurité (domain-first, RBAC, last-owner) par une simple lecture.
- Changer un code d'erreur / un contrat HTTP sans le vouloir (les tests e2e/contrat le détectent).

## Définition de "done" (migration d'une entité)

- [ ] Invariants dans l'entité/VO/domain service (pas dans le controller).
- [ ] `create()` sans événement ; factory métier/transition émet si nécessaire.
- [ ] `save(entity)` optimiste + tenant-scoped ; mapping conflit/unicité correct.
- [ ] Use case charge→mute→save→flush events en tx ; side-effects hors tx.
- [ ] Réponse HTTP projetée (pas de `version`/`domainEvents`).
- [ ] Specs unitaires (nominal + erreur + idempotence/conflit) + e2e si concerné.
- [ ] typecheck + lint + tests workspace verts.
- [ ] Docs `.opencode/` (context/cheatsheet/TASKS) mises à jour ; commits par couche.
