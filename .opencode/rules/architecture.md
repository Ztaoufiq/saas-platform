# Règles d'architecture

## Clean Architecture

L'API NestJS suit une architecture en couches. Le sens des dépendances pointe
toujours vers le centre (`core/`).

```
core/
├── domain/          # entités, value objects — aucune dépendance externe
└── application/     # use cases + ports (interfaces de repositories/services)
infra/               # adaptateurs : TypeORM, Mongoose, Redis, auth
modules/             # composition root : controllers + injection Nest
common/              # filtres, guards, decorators transverses
```

### Règles impératives

1. **Interdiction** : `core/` ne peut importer NestJS, TypeORM, Mongoose,
   BullMQ, cache-manager, ni aucun framework.
2. Les use cases dépendent de **ports** (interfaces) référencés par symboles :
   `TENANT_REPOSITORY`, `USER_REPOSITORY`, `PROJECT_REPOSITORY`,
   `AUDIT_GATEWAY`, `EMAIL_QUEUE`, `EMAIL_SENDER`, `DOMAIN_EVENT_PUBLISHER`,
   etc.
3. Les adaptateurs `infra/` implémentent les ports et sont enregistrés comme
   providers Nest (`{ provide: SYMBOL, useClass: ... }`).
4. Les modules Nest = **composition root** uniquement (câblage), pas de logique
   métier dans les controllers.
5. Les entités de persistance (`TypeOrm*Entity`, schémas Mongoose) restent dans
   `infra/` et sont converties en entités du domaine (`toDomain()`).
6. **Frontières de modules** : aucun import direct entre dossiers frères de
   `src/modules/*`. Toute communication inter-modules passe par les ports et
   use cases du `core/application`. Règle appliquée par ESLint
   (`no-restricted-imports`, modules détectés dynamiquement) dans
   `apps/api/eslint.config.mjs`.

## Packages partagés

- `packages/shared` (@saas/shared) : constantes (`QUEUES`, clés Redis, config
  API) et types transverses.
- `packages/shared-auth` (@saas/shared-auth) : logique d'authentification
  réutilisable par de futurs services — 100 % framework-free (aucune dépendance
  NestJS/passport/jsonwebtoken) :
  - `validateAccessTokenPayload(payload: unknown)` : validation des claims JWT
    (`sub` + `tenantId` requis).
  - `assertTenantAccess(userTenantId, requestTenantId)` : la règle d'isolation
    inter-tenants en un point unique.
  - Erreurs typées (`InvalidAccessTokenPayloadError`, `TenantMismatchError`)
    traduites en HTTP par les adaptateurs de l'API (`jwt.strategy`,
    `TenantGuard`), messages inchangés.

## Événements domaine

- Port `DomainEventPublisher` (`core/application/ports/domain-event-publisher.ts`)
  + catalogue typé `DOMAIN_EVENT_TYPES`.
- Publication depuis les use cases vers la file BullMQ `events`
  (`QUEUES.EVENTS`) ; processor stub qui journalise type/tenantId/occurredAt
  sans exposer le payload.
- Chaque événement porte obligatoirement un `tenantId` et un payload minimal
  non sensible.
- Sémantique actuelle : publication après persistance réussie (best-effort,
  pas encore de pattern outbox).

## SOLID

- **S** : chaque classe a une seule raison de changer.
- **O** : extension via composition/interfaces, pas de modification des classes
  existantes.
- **L** : les implémentations respectent les contrats des ports.
- **I** : des ports fins (spécifiques), pas de monolithe d'interface.
- **D** : dépendre des abstractions (`@Inject(SYMBOL)`), pas des classes concrètes.

## Frontend (Next.js)

- `src/app` : pages App Router.
- `src/lib` : clients (API, auth).
- Les composants serveur font les appels API (token en cookie httpOnly).
- Le multi-tenant : cookie `tenant_id` + header `x-tenant-id`.
