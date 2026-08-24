# AGENTS.md

Règles de collaboration pour tous les agents opencode de ce monorepo.

## Contexte
- SaaS multi-tenant (isolation par `tenantId`).
- Monorepo npm workspaces : `apps/web` (Next.js), `apps/api` (NestJS), `packages/shared`, `packages/shared-auth`.
- Base PostgreSQL (TypeORM) + MongoDB/DocumentDB (Mongoose), cache/queues Redis (BullMQ : `audit`, `email`, `events`).

## Règles d'or
1. Respecter la Clean Architecture : le `core/` ne dépend jamais de l'infra.
2. Toujours propager le `tenantId` dans les repositories (multi-tenant).
3. Ne jamais committer de secrets ; utiliser les variables d'environnement.
4. Suivre SOLID : un module = une responsabilité, dépendre des abstractions.
5. Ajouter les tests avec chaque feature (unit + e2e).
6. Les agents (reviewer/tester) valident avant tout merge.
7. Interdiction des imports directs entre modules (`src/modules/*`) :
   toute communication inter-modules passe par les ports du `core/`
   (règle appliquée par ESLint dans `apps/api/eslint.config.mjs`).

## Commandes utiles
- `npm run dev` — démarre API + Web en parallèle.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`.

## Langue
- Documentation et agents en français.
- Code (identifiants, commentaires) en anglais.
