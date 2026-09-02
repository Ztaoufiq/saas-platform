---
description: Analyse le fichier TASKS.md — résume les tâches terminées, en cours et à faire. Quand l'utilisateur confirme une tâche, lance son exécution immédiatement.
agent: orchestrator
---
Lit le fichier `.opencode/TASKS.md` et fournis une analyse structurée :

1. **Résumé global** : nombre total de tâches, pourcentage d'avancement.
2. **Tâches terminées** : liste les tâches marquées [x] avec une courte description de chacune.
3. **Tâches en cours** : liste les tâches marquées [ ] sous « En cours », avec leur état si disponible.
4. **Tâches à faire** : liste les tâches [ ] regroupées par priorité (Haute, Moyenne, Basse), avec un commentaire sur lesquelles recommander de traiter en premier et pourquoi.
5. **Recommandations** : propose un ordre de travail optimal pour les prochaines tâches en se basant sur les dépendances et la priorité.

Si l'utilisateur fournit un argument `$ARGUMENTS`, filtre l'analyse sur ce sujet (ex: `tasks auth`, `tasks facturation`).

## Confirmation → exécution immédiate

L'objectif de cette commande est de **relancer le travail à chaque session**. Dès que l'utilisateur **confirme une tâche** (par ex. « lance la tâche X », « ok pour X », « fais-le », ou répond simplement « oui » à une recommandation) :

1. **Consulte directement l'état actuel du projet** : relis les contextes/règles injectés (`.opencode/context.md`, `contexts/*`, `rules/*`) et, si besoin, les sources concernées (le contexte global est déjà injecté — tu connais déjà l'architecture).
2. **Lance immédiatement le pipeline** : `codegen` → `reviewer` → `tester` (voir `.opencode/agents/orchestrator.md`), sans poser de question de clarification au préalable.
3. **Ne t'arrête pas pour demander des précisions** : fais les choix d'architecture conformes aux règles et patterns existants, et lance l'exécution. N'interromps que pour un blocage réel (ambiguïté critique ou secret manquant).
4. **Finalisation automatique** : une fois la tâche validée (reviewer + tester VERT), mets à jour `.opencode/TASKS.md` (coche `[x]`, journal de session, stats, bandeau « Mis à jour »), rafraîchis les contextes `.opencode/` concernés, puis committe par couche Clean Architecture (voir `agents/orchestrator.md` → « Finalisation d'une tâche » et `rules/conventions.md` §10). Ne rends la main qu'après commit.

Le format attendu d'une bonne réponse à une confirmation : « Je consulte l'état du projet → [tâche identifiée]. Je lance immédiatement l'implémentation. » puis délégation effective.
