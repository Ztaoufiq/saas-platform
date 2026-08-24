# Scénario : Événements domaine (`events` — BullMQ + Redis)

## Contexte

- Redis disponible (`docker compose up -d redis`).
- API démarrée.

## Étapes

1. Créer un utilisateur réel (OAuth2 callback ou endpoint d'enregistrement) :
   le use case `RegisterUserUseCase` publie `user.registered` sur la file
   `events` (uniquement à la création, pas si l'email existe déjà).
2. Créer un projet : `CreateProjectUseCase` publie `project.created`.
3. Le `EventsProcessor` consomme le job et journalise :
   `[event] type=... tenant=... occurredAt=...` (jamais le payload brut).
4. Inspecter la file :

```bash
docker compose exec redis redis-cli LLEN bull:events:waiting
```

## Attendu

- Un événement par création réelle ; aucun événement sur branche
  « email déjà pris » ou `ConflictError` (slug dupliqué).
- Chaque événement porte le `tenantId` (isolation multi-tenant).
- Payloads minimaux et non sensibles (`userId`, `email`, `role` /
  `projectId`, `name`, `slug`) — pas de mot de passe, hash ni token.
- En cas de rejet, le job est retenté selon la config BullMQ
  (`attempts: 3`, `removeOnComplete: 100`).

## Commandes

```bash
npm run test -w @saas/api        # tests unitaires (use cases + EventsProcessor)
docker compose exec redis redis-cli LLEN bull:events:waiting
```
