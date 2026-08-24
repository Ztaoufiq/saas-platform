# Contexte projet

## Vision

Plateforme **SaaS multi-tenant** : chaque organisation (tenant) possède ses
utilisateurs, données et paramètres, isolés des autres tenants.

## Domaines

- **Tenants** : création et résolution d'un tenant (par `id` ou `slug`).
- **Utilisateurs** : membres d'un tenant, avec un rôle
  (`owner`, `admin`, `member`).
- **Authentification** : OAuth2 externe + JWT ; le `tenantId` est embarqué
  dans le JWT et vérifié par `TenantGuard` (logique partagée dans
  `packages/shared-auth`).
- **Audit** : journalisation des actions (documents MongoDB) enregistrées via
  la file Redis (BullMQ).
- **Événements domaine** : `user.registered` et `project.created` publiés
  depuis les use cases vers la file `events` (consommation stub, préparation
  message-driven).

## Contraintes métier

- Un slug de tenant est unique.
- Un utilisateur appartient à un seul tenant (email unique par tenant).
- L'isolation inter-tenants est une exigence de sécurité non négociable.

## Objectif d'architecture

Démontrer une base solide Clean Architecture + SOLID, prête à accueillir de
nouveaux domaines (facturation, analytics, etc.) en suivant les mêmes patterns.
