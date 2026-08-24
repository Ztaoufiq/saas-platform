---
description: Analyse le fichier TASKS.md — résume les tâches terminées, en cours et à faire
agent: orchestrator
---
Lit le fichier `.opencode/TASKS.md` et fournis une analyse structurée :

1. **Résumé global** : nombre total de tâches, pourcentage d'avancement.
2. **Tâches terminées** : liste les tâches marquées [x] avec une courte description de chacune.
3. **Tâches en cours** : liste les tâches marquées [ ] sous « En cours », avec leur état si disponible.
4. **Tâches à faire** : liste les tâches [ ] regroupées par priorité (Haute, Moyenne, Basse), avec un commentaire sur lesquelles recommander de traiter en premier et pourquoi.
5. **Recommandations** : propose un ordre de travail optimal pour les prochaines tâches en se basant sur les dépendances et la priorité.

Si l'utilisateur fournit un argument `$ARGUMENTS`, filtre l'analyse sur ce sujet (ex: `tasks auth`, `tasks facturation`).
