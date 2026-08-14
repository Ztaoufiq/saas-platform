---
name: code-analyzer
description: Analyse du code existant du monorepo (apps/api, apps/web, packages). Utiliser AVANT de modifier du code, pour comprendre la structure, les conventions et détecter des problèmes (SOLID, clean architecture, multi-tenant).
---

# Analyse de code

## Objectif

Comprendre le code cible avant toute modification, et détecter les
déviances par rapport aux règles du projet.

## Démarche

1. Identifier le périmètre : `apps/api/src/core`, `apps/api/src/infra`,
   `apps/api/src/modules`, `apps/web/src`, `packages/*`.
2. Lire les fichiers concernés et leurs dépendances directes (ports, modules).
3. Vérifier les points de vigilance :

   - **Clean Architecture** : `core/` ne doit importer ni Nest, ni TypeORM,
     ni Mongoose, ni Redis.
   - **SOLID** : responsabilité unique des classes ; dépendance aux interfaces.
   - **Multi-tenant** : le `tenantId` est-il propagé et filtré partout ?
   - **Couplage** : y a-t-il des imports circulaires entre modules ?
4. Documenter les findings : `fichier:ligne`, gravité, correction proposée.

## Sortie

Un rapport structuré en français : forces, problèmes (critique/majeur/mineur),
recommandations.
