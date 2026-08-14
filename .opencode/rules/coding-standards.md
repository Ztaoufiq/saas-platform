# Standards de code

## Général

- **Langue** : identifiants et commentaires en anglais ; docs/agents en français.
- Pas de commentaires superflus (le code doit se lire seul).
- Nommage : `camelCase` (variables/fonctions), `PascalCase` (classes/types),
  `UPPER_SNAKE_CASE` (constantes), `kebab-case` (fichiers/routes).
- Formatage : Prettier défini via `.editorconfig` (2 espaces, LF, UTF-8).

## TypeScript (strict)

- `strict: true` (hérité du tsconfig de base).
- Éviter `any` ; utiliser `unknown` puis narrowing si nécessaire.
- Privilégier `import type` pour les types (compatibilité `isolatedModules`).
- `noUncheckedIndexedAccess` : gérer les cas `undefined` sur les index.

## Backend NestJS

- DTOs avec `class-validator` + `class-transformer`, validés globalement
  (`ValidationPipe` avec `whitelist: true`).
- Controllers : peu de logique, délèguent aux use cases.
- Errors : `DomainError` du `core/errors` pour le métier, levées dans les use
  cases, traduites en HTTP par `HttpExceptionFilter`.
- Endpoints protégés : `@UseGuards(JwtAuthGuard, TenantGuard)`.
- Swagger (`@nestjs/swagger`) : documenter les DTOs et les routes exposées.

## Frontend Next.js

- App Router ; composants serveur par défaut, `'use client'` seulement pour
  l'interactivité.
- Requêtes API uniquement depuis les composants serveur / route handlers.
- Pas de secret côté client (`NEXT_PUBLIC_` uniquement pour des valeurs publiques).

## Tests

- Unit : `*.spec.ts` à côté du code testé (Jest + ts-jest).
- E2E : `apps/api/test/*.e2e-spec.ts` (supertest).
- Chaque use case : test nominal + test d'erreur.
