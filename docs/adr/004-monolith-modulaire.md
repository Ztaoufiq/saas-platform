# ADR-004 : Monolithe modulaire plutôt que microservices

## Statut

Accepté

## Contexte

La question du passage à une architecture microservices se pose pour
permettre des déploiements indépendants et un scaling divergent entre modules.

## Décision

Nous adoptons une stratégie de **monolithe modulaire d'abord** :

- Le code est organisé en modules avec des frontières strictes (ESLint)
- La communication inter-modules passe par les ports du `core/`
- L'extraction en microservices ne sera faite que si un **driver réel** apparaît
  (équipes multiples, scaling divergent, déploiements indépendants)

### Phase 0 (terminée)
- Règle ESLint `no-restricted-imports` sur les modules
- Package `shared-auth` extrait (réutilisable par de futurs services)
- Événements domaine publiés vers BullMQ (habituer au modèle message-driven)

### Phase 1 (conditionnelle)
- Extraction des workers (audit, email) en services séparés
- Service Facturation comme nouveau bounded context
- API Gateway pour le routage

## Conséquences

### Positives
- Simplicité de développement et de débogage
- Pas de complexité de déploiement distribué
- Prêt à extraire si nécessaire (frontières déjà en place)
- Tests e2e plus simples (pas de communication inter-services)

### Négatives
- Pas de scaling indépendant par module
- Pas de déploiement indépendant
- Risque de monolithe si les frontières ne sont pas respectées

## Alternatives considérées

1. **Microservices dès le départ** : rejeté — complexité prématurée, pas de driver
2. **Monolithe sans frontières** : rejeté — impossible d'extraire plus tard
3. **Extraction partielle immédiate** : rejeté — coût sans bénéfice tant qu'il n'y a qu'une équipe
