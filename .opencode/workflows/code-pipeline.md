# Workflow : pipeline de code

Processus à suivre pour toute nouvelle feature ou correction.

## 1. Planification

- **orchestrator** analyse la demande, lit les contextes et règles.
- Définir le périmètre : quelle couche (`core`, `infra`, `modules`, `web`).

## 2. Génération

- **codegen** implémente en respectant Clean Architecture + SOLID.
- Ajout des tests unitaires et du scénario dans `tests/scenarios/`.

## 3. Vérification technique

Exécuter dans l'ordre :

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Corriger chaque échec avant de continuer.

## 4. Review

- **reviewer** contrôle : SOLID, clean architecture, multi-tenant, sécurité.
- Refus → retour à l'étape 2 avec la liste des problèmes.

## 5. Tests e2e

- **tester** exécute `npm run test:e2e` (services docker : postgres, mongo,
  redis) et valide les scénarios.

## 6. Livraison

- Verdicts reviewer/tester **positifs** obligatoires.
- Commit + MR/PR, pipeline GitLab CI vert.
