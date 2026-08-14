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
   `TENANT_REPOSITORY`, `USER_REPOSITORY`, etc.
3. Les adaptateurs `infra/` implémentent les ports et sont enregistrés comme
   providers Nest (`{ provide: SYMBOL, useClass: ... }`).
4. Les modules Nest = **composition root** uniquement (câblage), pas de logique
   métier dans les controllers.
5. Les entités de persistance (`TypeOrm*Entity`, schémas Mongoose) restent dans
   `infra/` et sont converties en entités du domaine (`toDomain()`).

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
