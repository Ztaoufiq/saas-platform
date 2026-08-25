# ADR-001 : Architecture en couches (Clean Architecture)

## Statut

Accepté

## Contexte

Le backend NestJS doit être maintenable, testable et prêt à évoluer vers
des microservices si nécessaire. La question est de savoir comment organiser
le code pour séparer la logique métier des détails d'implémentation.

## Décision

Nous adoptons une **Clean Architecture en 3 couches** :

```
core/     → domaine + application (aucune dépendance framework)
infra/    → adaptateurs (TypeORM, Mongoose, Redis, NestJS)
modules/  → composition root (câblage NestJS)
```

Le sens des dépendances pointe toujours vers le centre (`core/`).

## Conséquences

### Positives
- Le `core/` est testable sans framework (tests unitaires rapides)
- Les adaptateurs sont remplaçables (ex: changer de BD sans toucher au domaine)
- La communication inter-modules passe par les ports (pas d'imports directs)
- Prêt pour l'extraction en microservices (les ports deviennent des contrats API)

### Négatives
- Plus de fichiers à créer pour une nouvelle feature (port + adapter + module)
- Courbe d'apprentissage pour les nouveaux développeurs
- La couche `infra/` peut grossir si on ne fait pas attention

## Alternatives considérées

1. **Structure plate** (tout dans `src/`) : rejeté — impossible de séparer le domaine
2. **Feature-based** (dossiers par feature) : rejeté — couplage trop fort entre features
3. **Hexagonal Architecture** : similaire, mais les ports/adapters sont plus formels que nécessaire pour ce projet
