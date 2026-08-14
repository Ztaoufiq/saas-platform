# Règles de sécurité

## Secrets

- **Jamais** de secrets en dur dans le code ni dans les fichiers commités.
- Toute configuration sensible passe par les variables d'environnement
  (`.env`, secrets GitLab, secrets K8s, `{env:VAR}` d'opencode).
- Le fichier `.env` est ignoré par git (`.gitignore`) ; seul `.env.example`
  est versionné (valeurs par défaut non sensibles).
- `JWT_SECRET` doit avoir au moins 16 caractères et être différent par
  environnement (validé par `env.validation.ts`).

## Authentification / Autorisation

- OAuth2 (Authorization Code) pour l'authentification externe.
- JWT émis avec une durée de vie courte (`JWT_EXPIRES_IN`).
- Toute route accédant à des données utilisateur porte `JwtAuthGuard`.
- Le contrôle d'accès repose sur le `tenantId` et le `role`.

## Multi-tenant (isolation critique)

- L'utilisateur ne peut jamais accéder aux données d'un autre tenant.
- Les repositories **doivent** filtrer par `tenantId` dans les requêtes
  (`findById` → `where: { id, tenantId }`).
- `TenantGuard` vérifie que le `tenantId` de la requête correspond à celui du
  JWT ; ne jamais faire confiance à un `tenantId` seul sans auth.
- Laisser des requêtes sans filtre tenant = vulnérabilité critique à signaler
  immédiatement au reviewer.

## Injection & entrées

- Validation stricte des entrées (`ValidationPipe` whitelist + DTOs).
- Pas de concaténation de SQL brute ; utiliser les APIs TypeORM paramétrées.
- Échapper / projeter les réponses (pas d'exposition de champs internes).

## Infrastructure

- VPC privé : bases de données non exposées sur Internet (seulement via le
  cluster EKS ou un accès managé).
- Secrets K8s via AWS Secrets Manager / EKS Secrets Store CSI (pas de secrets
  en clair dans les valeurs Helm commitées).
- S3 : buckets privés par défaut, chiffrement AES-256/SSE.

## Checklist avant merge

- [ ] Pas de secret (grep des clés/tokens dans le diff).
- [ ] Routes protégées par les guards appropriés.
- [ ] Filtrage `tenantId` vérifié par le reviewer.
- [ ] Validation des entrées sur les endpoints.
