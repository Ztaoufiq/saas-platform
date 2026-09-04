# Conventions du projet

> Référence complète pour les agents IA et les développeurs humains.
> Les identifiants et commentaires de code sont en **anglais**.
> La documentation et les agents sont en **français**.

---

## 1. Nommage

### Fichiers

| Contexte | Convention | Exemple |
|----------|------------|---------|
| Composants React / Classes NestJS | `kebab-case.ts` / `kebab-case.tsx` | `auth.controller.ts`, `members-client.tsx` |
| Tests | `*.spec.ts` ou `*.spec.tsx` | `api.spec.ts`, `route.spec.ts` |
| Dossiers de tests | `__tests__/` | `src/lib/__tests__/api.spec.ts` |
| Routes Next.js | Dossier = route | `src/app/api/auth/refresh/route.ts` |
| Config / utils | `kebab-case.ts` | `duration.ts`, `http-exception.filter.ts` |

### Identifiants

| Type | Convention | Exemple |
|------|------------|---------|
| Variables / fonctions | `camelCase` | `accessToken`, `fetchCurrentUser()` |
| Classes / interfaces / types | `PascalCase` | `AuthService`, `MeResponse`, `CreateProjectInput` |
| Constantes exportées | `UPPER_SNAKE_CASE` | `ACCESS_TOKEN_COOKIE`, `EMAIL_SENDER`, `QUEUES` |
| Symboles d'injection NestJS | `UPPER_SNAKE_CASE` (Symbol) | `USER_REPOSITORY`, `REFRESH_TOKEN_STORE` |
| Enums | `PascalCase` (type) + `UPPER_SNAKE_CASE` (valeurs) | `UserRole.Admin`, `Environment.Production` |

### Routes API (NestJS)

- Préfixe global : `/api/v1`
- Format : `kebab-case` au pluriel
- Exemples : `/api/v1/users`, `/api/v1/projects`, `/api/v1/tenants`
- Sous-ressources : `/api/v1/users/:id/invite`

### Routes BFF (Next.js)

- Format : `/api/auth/exchange`, `/api/auth/refresh`
- Ressources : `/api/members/:id`, `/api/projects`
- Pages : `/dashboard`, `/members`, `/projects`, `/login`, `/callback`

### Base de données

- Tables : `snake_case` au pluriel (TypeORM gère via `@Entity('users')`)
- Colonnes : `snake_case` (géré par TypeORM `namingStrategy` si configuré)
- MongoDB : collection au pluriel (Mongoose convention)

---

## 2. Architecture — Ajouter un nouveau domaine

### Étape 1 : Domaine (`core/domain/`)

Créer l'entité métier :

```typescript
// core/domain/invoice.entity.ts
export enum InvoiceStatus {
  Draft = 'draft',
  Pending = 'pending',
  Paid = 'paid',
}

export interface Invoice {
  id: string;
  tenantId: string;
  amount: number;
  status: InvoiceStatus;
  createdAt: Date;
}

export class Invoice {
  static create(props: Omit<Invoice, 'createdAt'>): Invoice {
    return { ...props, createdAt: new Date() };
  }
}
```

### Étape 2 : Ports (`core/application/ports/`)

Définir les interfaces de sortie :

```typescript
// core/application/ports/invoice.repository.ts
export interface InvoiceRepository {
  create(params: CreateInvoiceParams): Promise<Invoice>;
  findById(params: FindInvoiceParams): Promise<Invoice | null>;
  list(params: ListInvoiceParams): Promise<Invoice[]>;
}

export const INVOICE_REPOSITORY = Symbol('INVOICE_REPOSITORY');
```

### Étape 3 : Use Cases (`core/application/use-cases/`)

Un use case = une seule responsabilité :

```typescript
// core/application/use-cases/create-invoice.use-case.ts
export class CreateInvoiceUseCase {
  constructor(
    @Inject(INVOICE_REPOSITORY)
    private readonly invoiceRepository: InvoiceRepository,
  ) {}

  async execute(input: CreateInvoiceInput): Promise<Invoice> {
    // Logique métier
    return this.invoiceRepository.create({ ... });
  }
}
```

### Étape 4 : Adaptateurs (`infra/`)

**Repository (TypeORM) :**

```typescript
// infra/persistence/typeorm/invoice.repository.ts
@Injectable()
export class TypeOrmInvoiceRepository implements InvoiceRepository {
  constructor(
    @InjectRepository(TypeOrmInvoiceEntity)
    private readonly repo: Repository<TypeOrmInvoiceEntity>,
  ) {}

  async findById(params: FindInvoiceParams): Promise<Invoice | null> {
    const entity = await this.repo.findOne({
      where: { id: params.id, tenantId: params.tenantId }, // FILTRE TENANT
    });
    return entity?.toDomain() ?? null;
  }
}
```

**Controller (NestJS) :**

```typescript
// modules/invoices/invoices.controller.ts
@ApiTags('invoices')
@Controller('invoices')
@UseGuards(JwtAuthGuard, TenantGuard)
export class InvoicesController {
  constructor(private readonly createInvoice: CreateInvoiceUseCase) {}

  @Post()
  async create(@Body() dto: CreateInvoiceDto, @CurrentUser() user: AuthenticatedUser) {
    return this.createInvoice.execute({ ...dto, tenantId: user.tenantId });
  }
}
```

### Étape 5 : Module NestJS (`modules/`)

```typescript
// modules/invoices/invoices.module.ts
@Module({
  imports: [QueueModule], // si besoin de files
  controllers: [InvoicesController],
  providers: [
    {
      provide: INVOICE_REPOSITORY,
      useClass: TypeOrmInvoiceRepository,
    },
    {
      provide: CreateInvoiceUseCase,
      useFactory: (repo: InvoiceRepository) => new CreateInvoiceUseCase(repo),
      inject: [INVOICE_REPOSITORY],
    },
  ],
})
export class InvoicesModule {}
```

### Étape 6 : Enregistrer dans AppModule

```typescript
// app.module.ts
imports: [
  // ...existing modules
  InvoicesModule,
],
```

### Étape 7 : Tests

- **Unit** : `core/application/use-cases/create-invoice.use-case.spec.ts` (mock le port)
- **Unit** : `infra/persistence/typeorm/invoice.repository.spec.ts` (mock TypeORM)
- **E2E** : `test/invoices.e2e-spec.ts` (supertest, AppTestingModule)

---

## 3. Architecture — Ajouter un endpoint API

### Checklist

1. **DTO** dans `modules/<domain>/dto/<action>.dto.ts` avec `class-validator`
2. **Use Case** dans `core/application/use-cases/` (logique métier)
3. **Controller** dans `modules/<domain>/<domain>.controller.ts` (décoration + delegation)
4. **Guards** : `@UseGuards(JwtAuthGuard, TenantGuard)` sur les routes protégées
5. **Swagger** : `@ApiOperation`, `@ApiResponse`, `@ApiBody` sur chaque endpoint
6. **Tests** : unit (use case) + e2e (endpoint)

### Exemple de DTO

```typescript
// modules/invoices/dto/create-invoice.dto.ts
export class CreateInvoiceDto {
  @ApiProperty({ example: 99.99 })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({ example: 'INV-2025-001' })
  @IsString()
  @IsNotEmpty()
  reference: string;
}
```

---

## 4. Architecture — Ajouter un endpoint BFF (Next.js)

### Emplacement

- Route handler : `src/app/api/<path>/route.ts`
- Lib associée : `src/lib/<domain>.ts`

### Pattern

```typescript
// src/app/api/invoices/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/route-handler';
import { createInvoice } from '@/lib/invoices';

export async function POST(req: NextRequest): Promise<NextResponse> {
  let payload: CreateInvoicePayload;
  try {
    payload = (await req.json()) as CreateInvoicePayload;
  } catch {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  }

  // Validation
  if (typeof payload.amount !== 'number') {
    return NextResponse.json({ error: 'Montant requis' }, { status: 400 });
  }

  try {
    await createInvoice(payload);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
```

### Helpers BFF partagés (edge consolidé)

- `src/lib/api-config.ts` : `apiBaseUrl()` (URL API) et `apiUrl(path)` (concaténation
  normalisée des slashes) — source de vérité depuis `API_PREFIX`/`API_VERSION` de
  `@saas/shared` (override `NEXT_PUBLIC_API_URL`, chaîne vide → fallback).
- `src/lib/route-handler.ts` : `handleApiError(error)` — mapping DRY `ApiError` → HTTP
  (401 = « non authentifié », autre statut = message, inconnu = 500 « Erreur
  interne du serveur »). Utilisé par tous les route handlers members/projects.
- Les route handlers auth (exchange/refresh) ont une gestion d'erreur dédiée
  (cookies de session) — ne pas les forcer dans `handleApiError`.

### Lib associée

```typescript
// src/lib/invoices.ts
import { ApiError, apiFetch } from './api';

export async function createInvoice(input: CreateInvoiceInput): Promise<void> {
  await apiFetch<unknown>('/invoices', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
```

---

## 5. Patterns — Error Handling

### Chaîne complète

```
Use Case → DomainError → HttpExceptionFilter → Réponse HTTP
```

### Types d'erreurs

| Erreur | Code | HTTP | Usage |
|--------|------|------|-------|
| `DomainError` (base) | `GENERIC` | 409 | Erreur métier générique |
| `NotFoundError` | `NOT_FOUND` | 404 | Ressource introuvable |
| `ForbiddenError` | `FORBIDDEN` | 403 | Accès interdit |
| `InvalidRefreshTokenError` | `REFRESH_TOKEN.INVALID` | 401 | Refresh token invalide |
| `ConflictError` | `CONFLICT` | 409 | Conflit (slug duplicaté, etc.) |

### Règles

- Les erreurs sont levées dans les **use cases** (couche `core/`), jamais dans les controllers
- Le `HttpExceptionFilter` traduit automatiquement `DomainError` → HTTP
- Les messages d'erreur ne doivent **jamais** révéler la raison exacte (sécurité)
- Exemple : `"Refresh token invalide ou expiré"` (pas `"Token not found in Redis"`)

---

## 6. Patterns — Multi-tenant

### Règle d'or

> Chaque requête à la base de données **doit** filtrer par `tenantId`.

### Propagation

```
Header x-tenant-id → TenantGuard → Controller → Use Case → Repository (where: { tenantId })
```

### Points de contrôle

1. **TenantGuard** : vérifie que `x-tenant-id` === `user.tenantId` (depuis le JWT)
2. **Repository** : tous les `find*` incluent `tenantId` dans la clause WHERE
3. **Use Case** : reçoit `tenantId` du controller (via `@CurrentUser()` ou `@TenantId()`)

### Erreur en cas de violation

```typescript
// TenantGuard
assertTenantAccess(userTenantId, requestTenantId);
// → TenantMismatchError si différent
```

---

## 7. Patterns — Auth Guards

### Ordre des guards

```typescript
@UseGuards(JwtAuthGuard, TenantGuard)
// 1. JwtAuthGuard : vérifie le JWT, remplit request.user
// 2. TenantGuard : vérifie l'isolation tenant
```

### Routes publiques (pas de guard)

- `GET /auth/login`
- `GET /auth/oauth/callback`
- `POST /auth/exchange`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /health`

### Rate limiting sur routes publiques

```typescript
@Throttle({ default: { limit: 10, ttl: 60_000 } })
```

---

## 8. Patterns — DTOs

### Règles

1. Tous les DTOs utilisent `class-validator` + `class-transformer`
2. Le `ValidationPipe` global applique `whitelist: true` (supprime les champs inconnus)
3. Les DTOs sont documentés avec `@nestjs/swagger`
4. Un DTO par opération (CreateInvoiceDto, UpdateInvoiceDto, etc.)

### Imports

```typescript
import { IsString, IsNumber, IsOptional, Min, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
```

---

## 9. Patterns — Tests

### Backend (NestJS)

| Type | Outil | Emplacement | Commande |
|------|-------|-------------|----------|
| Unit | Jest + ts-jest | `src/**/*.spec.ts` | `npm test` |
| E2E | Jest + supertest | `test/*.e2e-spec.ts` | `npm run test:e2e` |

### Frontend (Next.js)

| Type | Outil | Emplacement | Commande |
|------|-------|-------------|----------|
| Unit | Vitest + jsdom | `src/**/*.spec.ts` | `npm test` |
| Composant | @testing-library/react | `src/**/*.spec.tsx` | `npm test` |

### Conventions de test

- Chaque use case : test nominal + test d'erreur
- Chaque route handler : test succès + test validation + test erreur
- Mocks : `vi.mock()` (Vitest) ou `jest.mock()` (Jest)
- Pattern AAA (Arrange-Act-Assert)
- `beforeEach` / `afterEach` pour nettoyer les mocks

### Mock pattern pour `next/headers`

```typescript
vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({
    get: vi.fn((name: string) => {
      if (name === 'access_token') return { value: 'test-token' };
      if (name === 'tenant_id') return { value: 'test-tenant' };
      return undefined;
    }),
  }),
}));
```

---

## 10. Git Conventions

### Messages de commit

Format : `<type>(<scope>): <description>`

| Type | Usage |
|------|-------|
| `feat` | Nouvelle fonctionnalité |
| `fix` | Correction de bug |
| `test` | Ajout/modification de tests |
| `docs` | Documentation |
| `refactor` | Refactorisation sans changement de comportement |
| `chore` | Maintenance (deps, config, CI) |

### Exemples

```
feat(auth): implement refresh token rotation
feat(email): replace stub with real SMTP sender via nodemailer
test(web): add frontend unit tests with Vitest (64 tests)
docs(tasks): mark refresh token rotation as completed
chore(deps): update NestJS to v11
```

### Branches

- `main` : branche principale, toujours stable
- `feat/*` : branches de fonctionnalité
- `fix/*` : branches de correction
- Pas de commit direct sur `main` sans validation reviewer/tester

### Découpage des commits (obligatoire)

Ne **jamais** regrouper toutes les modifications d'une feature en un seul
commit. Découper en **petits commits cohérents par couche de la Clean
Architecture**, du centre vers la périphérie, puis docs/méta :

1. `feat(core)` : domaines, value objects, ports/interfaces (`core/domain`,
   `core/application/ports`).
2. `feat(correlation|persistence|queue|...)` : adaptateurs `infra/` par
   domaine technique (un commit par adaptateur/worker/migration).
3. `feat(middleware|guards|app)` : câblage `common/` + composition roots
   (`app.module.ts`) une fois qu'ils dépendent du port.
4. `test(...)` / specs : rattachées au commit de la couche qu'elles testent
   (pas de commit de tests isolé sauf refactor mineur).
5. `docs(opencode)` : les fichiers `.opencode/` (contextes, règles,
   cheatsheet, architecture, scénarios) dans un commit distinct.
6. `chore(tasks)` : `.opencode/TASKS.md` (suivi + stats + journal) en dernier.

Contraintes :
- Chaque commit doit **compiler et rester cohérent** isolément (le port avant
  ses consommateurs).
- Ne pas mélanger responsabilités distinctes dans un même commit.
- Porter les taux de test et stats exacts dans les messages (ex. `58 suites /
  272 tests`).
