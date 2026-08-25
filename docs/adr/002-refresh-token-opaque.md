# ADR-002 : Tokens de refresh opaques (pas des JWT)

## Statut

Accepté

## Contexte

Après l'authentification OAuth2, le serveur émet un access token (JWT, 15 min)
et un refresh token pour renouveler la session. La question est de savoir
quel format utiliser pour le refresh token.

## Décision

Le refresh token est un **token opaque** (pas un JWT) :
- 256 bits d'entropie (`randomBytes(32)`)
- Encodé en base64url (cookie-safe, 43 caractères)
- Stocké hashé (SHA-256) dans Redis avec TTL
- Sémantique **one-time** : chaque token ne peut être utilisé qu'une seule fois
- **Rotation** : chaque refresh produit un nouveau token

## Conséquences

### Positives
- Aucune donnée sensible dans le token lui-même (le payload est dans Redis)
- Révocation instantanée (suppression de la clé Redis)
- Détection de vol possible (replay d'un token déjà consommé)
- Pas de problème de taille de cookie (43 caractères vs. JWT de 500+)

### Négatives
- Nécessite Redis opérationnel pour la validation (pas de JWT self-contained)
- Pas de vérification offline (impossible de valider sans Redis)

## Alternatives considérées

1. **Refresh token JWT** : rejeté — données sensibles dans le token, révocation difficile
2. **Refresh token en BDD** : rejeté — Redis est plus performant pour ce cas d'usage
3. **Rotation sans one-time** : rejeté — pas de détection de vol
