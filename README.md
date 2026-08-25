# SaaS Multi-Tenant

Plateforme **SaaS multi-tenant** construite en Clean Architecture avec NestJS (backend), Next.js (frontend) et une infrastructure AWS automatisée.

## Caractéristiques

- **Multi-tenant** : isolation stricte par `tenantId` (toutes les couches)
- **Authentification** : OAuth2 (Authorization Code) + JWT avec rotation des refresh tokens
- **Clean Architecture** : séparation stricte domaine/infra/composition
- **Email** : envoi SMTP (nodemailer) avec fallback logger en dev
- **Audit** : journalisation des actions via BullMQ → MongoDB
- **Événements domaine** : `user.registered`, `project.created` via BullMQ
- **Rate limiting** : protection anti-abus avec kill-switch configurable

## Stack technique

| Couche | Technologie |
|--------|-------------|
| Frontend | Next.js 15 (App Router), React 19, TypeScript |
| Backend | NestJS 11, TypeScript, Swagger |
| Base relationnelle | PostgreSQL 16 (TypeORM) |
| Base documentaire | MongoDB 7 (Mongoose) |
| Cache / Files | Redis 7 (BullMQ : audit, email, events) |
| Auth | OAuth2 + JWT (passport-jwt) |
| Infra | AWS (Terraform) + Helm + GitLab CI |
| Tests API | Jest + supertest |
| Tests Web | Vitest + jsdom + @testing-library |

## Prérequis

- Node.js >= 22
- npm >= 10
- Docker Compose (pour les services locaux)

## Démarrage rapide

```bash
# 1. Installer les dépendances
npm install

# 2. Démarrer les services locaux
docker compose up -d postgres mongo redis

# 3. Copier le fichier d'environnement
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# 4. Démarrer l'application
npm run dev
```

L'API est accessible sur `http://localhost:3001` et le frontend sur `http://localhost:3000`.

## Structure du projet

```
├── apps/
│   ├── api/                    # Backend NestJS
│   │   └── src/
│   │       ├── core/           # Domaine (entités, use cases, ports)
│   │       ├── infra/          # Adaptateurs (TypeORM, Redis, BullMQ)
│   │       ├── modules/        # Composition root (controllers, DTOs)
│   │       └── common/         # Transversal (guards, filters, decorators)
│   │
│   └── web/                    # Frontend Next.js
│       └── src/
│           ├── app/            # Pages App Router
│           └── lib/            # Utilities (api, auth, members, projects)
│
├── packages/
│   ├── shared/                 # Constantes et types partagés
│   ├── shared-auth/            # Validation JWT (framework-free)
│   └── config/                 # tsconfig + ESLint partagés
│
├── infra/
│   ├── terraform/              # Infra AWS (VPC, EKS, RDS, etc.)
│   └── helm/                   # Charts de déploiement
│
└── docs/
    └── adr/                    # Architecture Decision Records
```

## Commandes

| Commande | Description |
|----------|-------------|
| `npm run dev` | Démarre API + Web en parallèle |
| `npm run lint` | ESLint sur tout le monorepo |
| `npm run typecheck` | Vérification TypeScript |
| `npm test` | Tests unitaires (Jest API + Vitest Web) |
| `npm run test:e2e` | Tests e2e API (nécessite Docker) |
| `npm run build` | Build production |

### Sous-projets

```bash
# API seule
cd apps/api && npm test
cd apps/api && npm run test:e2e

# Web seule
cd apps/web && npm test
```

## Architecture

Le projet suit une **Clean Architecture** en couches :

```
core/     → Domaine (entités, use cases, ports) — aucune dépendance framework
infra/    → Adaptateurs (TypeORM, Mongoose, Redis, BullMQ)
modules/  → Composition root (controllers, DTOs, module NestJS)
common/   → Transversal (guards, filters, decorators)
```

### Règles clés

1. Le `core/` ne dépend **jamais** de l'infra (pas de Nest, TypeORM, Redis)
2. La communication inter-modules passe par les **ports** du `core/`
3. Chaque use case a **une seule responsabilité** (principe SOLID)
4. Le `tenantId` est **propagé partout** (header → guard → controller → repository)

Pour plus de détails, voir `.opencode/rules/conventions.md`.

## Tests

### Backend (API)

- **Unitaires** : `apps/api/src/**/*.spec.ts` (Jest)
- **E2E** : `apps/api/test/*.e2e-spec.ts` (Jest + supertest)

### Frontend (Web)

- **Unitaires** : `apps/web/src/**/*.spec.ts` (Vitest + jsdom)
- **Composants** : `apps/web/src/**/*.spec.tsx` (Vitest + @testing-library/react)

### Validation

Avant chaque merge, valider :
```bash
npm run lint && npm run typecheck && npm test
```

## Sécurité

- Les secrets ne sont **jamais** commités (variables d'environnement uniquement)
- JWT avec durée de vie courte (15 min par défaut)
- Refresh tokens opaques avec rotation one-time
- Rate limiting sur toutes les routes (kill-switch configurable)
- Isolation multi-tenant vérifiée par `TenantGuard`

## Décisions d'architecture

Les décisions clés sont documentées dans `docs/adr/` :

- [ADR-001](docs/adr/001-clean-architecture.md) : Architecture en couches
- [ADR-002](docs/adr/002-refresh-token-opaque.md) : Tokens de refresh opaques
- [ADR-003](docs/adr/003-nodemailer-smtp.md) : nodemailer comme client SMTP
- [ADR-004](docs/adr/004-monolith-modulaire.md) : Monolithe modulaire vs microservices
- [ADR-005](docs/adr/005-vitest-frontend.md) : Vitest pour les tests frontend

## License

Propriétaire — Tous droits réservés.
