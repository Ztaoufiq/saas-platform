# Configuration de test / validation (harness)

## Démarrage de l'environnement de test

Les services requis pour les tests e2e sont définis dans `docker-compose.yml` :

```bash
docker compose up -d postgres mongo redis
```

## Commandes de validation

| Commande | Portée | Prérequis |
|---|---|---|
| `npm run lint` | API + Web | aucun |
| `npm run typecheck` | API + Web | aucun |
| `npm run test` | API (unit, Jest) | aucun |
| `npm run test:e2e` | API (e2e, Jest + supertest) | postgres, mongo, redis |
| `npm run build` | API + Web | aucun |

## Critères de validation d'une feature

1. Lint et typecheck verts.
2. Tests unitaires couvrant les use cases du `core/` (au minimum les chemins
   nominal et d'erreur).
3. Scénario e2e ajouté dans `.opencode/tests/scenarios/`.
4. Aucune fuite de `tenantId` : vérifier que chaque repository filtre bien par
   tenant, et que les guards sont posés sur les routes protégées.
5. L'agent **reviewer** valide puis l'agent **tester** valide avant merge.
6. La finalisation est automatique : mise à jour de `.opencode/TASKS.md`
   (tâche `[x]`, journal, stats) + des contextes `.opencode/` concernés, puis
   commit par couche Clean Architecture — voir `agents/orchestrator.md` ->
   « Finalisation d'une tâche » et `rules/conventions.md` §10.

## Scénarios de test

Les scénarios se trouvent dans `.opencode/tests/scenarios/`. Chaque scénario
décrit : le contexte, les étapes, les résultats attendus et les commandes à
exécuter.
