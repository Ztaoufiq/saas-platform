# Scénario : File d'audit (BullMQ + Redis)

## Contexte

- Redis disponible (`docker compose up -d redis`).
- API démarrée.

## Étapes

1. Publier un job `audit` sur la file (ex. via `AuditQueue`).
2. Le `AuditProcessor` consomme le job.
3. Vérifier les logs du processor :
   `[audit] tenant=... action=... resource=...`.
4. Inspecter la file :

```bash
docker compose exec redis redis-cli LLEN bull:audit:completed
```

## Attendu

- Le job est traité et sorti de la file `waiting`.
- Aucune donnée d'un tenant n'est mélangée avec un autre dans les jobs.
- En cas de rejet, le job est retenté selon la config BullMQ (retry).

## Commandes

```bash
npm run test -w @saas/api        # tests unitaires (AuditProcessor)
docker compose exec redis redis-cli LLEN bull:audit:waiting
```
