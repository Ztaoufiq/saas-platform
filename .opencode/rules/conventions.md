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

Créer une entité **riche** (agrégat) :

```typescript
// core/domain/invoice.entity.ts
import { InvoiceStatus, type InvoiceId } from '@saas/shared';
import { randomUUID } from 'node:crypto';
import { DomainError } from '../errors/domain-error';
import { AggregateRoot } from './aggregate-root';
import { DOMAIN_EVENT_TYPES } from './domain-event';
import { TenantId } from './tenant.entity';

export type { InvoiceId };
export { InvoiceStatus };

export class Invoice extends AggregateRoot {
  private constructor(
    public readonly id: InvoiceId,
    public readonly tenantId: TenantId,
    public stripeInvoiceId: string | null,
    public readonly amountCents: number,
    public readonly currency: string,
    public status: InvoiceStatus,
    public readonly description: string | null,
    public readonly customerEmail: string | null,
    public paidAt: Date | null,
    public readonly createdAt: Date,
    public updatedAt: Date,
    public version: number,
  ) {
    super();
  }

  static create(props: {
    id: InvoiceId;
    tenantId: TenantId;
    stripeInvoiceId?: string | null;
    amountCents: number;
    currency?: string;
    status?: InvoiceStatus;
    description?: string | null;
    customerEmail?: string | null;
    paidAt?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Invoice {
    const createdAt = props.createdAt ?? new Date();
    return new Invoice(
      props.id,
      props.tenantId,
      props.stripeInvoiceId ?? null,
      props.amountCents,
      props.currency?.trim().toLowerCase() || 'usd',
      props.status ?? InvoiceStatus.DRAFT,
      props.description ?? null,
      props.customerEmail ?? null,
      props.paidAt ?? null,
      createdAt,
      props.updatedAt ?? createdAt,
      props.version ?? 0,
    );
  }

  static register(props: {
    id?: InvoiceId;
    tenantId: TenantId;
    stripeInvoiceId?: string | null;
    amountCents: number;
    currency?: string;
    status?: InvoiceStatus;
    description?: string | null;
    customerEmail?: string | null;
    paidAt?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Invoice {
    if (!Number.isInteger(props.amountCents) || props.amountCents <= 0) {
      throw new DomainError(
        'amountCents must be a positive integer',
        'INVOICE.INVALID',
      );
    }

    const invoice = Invoice.create({ ...props, id: props.id ?? randomUUID() });
    invoice.record({
      type: DOMAIN_EVENT_TYPES.INVOICE_CREATED,
      tenantId: invoice.tenantId,
      occurredAt: new Date().toISOString(),
      payload: {
        invoiceId: invoice.id,
        amountCents: invoice.amountCents,
        currency: invoice.currency,
      },
    });
    return invoice;
  }

  markPaid(stripeInvoiceId: string, now: Date = new Date()): void {
    if (this.status === InvoiceStatus.PAID) {
      return;
    }
    this.status = InvoiceStatus.PAID;
    this.stripeInvoiceId = stripeInvoiceId;
    this.paidAt = now;
    this.updatedAt = now;
    this.record({
      type: DOMAIN_EVENT_TYPES.INVOICE_PAID,
      tenantId: this.tenantId,
      occurredAt: now.toISOString(),
      payload: { invoiceId: this.id, stripeInvoiceId },
    });
  }

  cancel(now: Date = new Date()): void {
    if (this.status === InvoiceStatus.CANCELLED) {
      return;
    }
    this.status = InvoiceStatus.CANCELLED;
    this.updatedAt = now;
  }

  /**
   * Idempotent transition: replaying an already-failed Stripe webhook is a
   * no-op and records no event.
   */
  markFailed(stripeInvoiceId: string, now: Date = new Date()): void {
    if (this.status === InvoiceStatus.FAILED) {
      return;
    }
    this.status = InvoiceStatus.FAILED;
    this.stripeInvoiceId = stripeInvoiceId;
    this.paidAt = null;
    this.updatedAt = now;
    this.record({
      type: DOMAIN_EVENT_TYPES.INVOICE_FAILED,
      tenantId: this.tenantId,
      occurredAt: now.toISOString(),
      payload: { invoiceId: this.id, stripeInvoiceId },
    });
  }
}
```

*Extrait — voir §11 pour le patron complet.*

### Étape 2 : Ports (`core/application/ports/`)

Définir les interfaces de sortie :

```typescript
// core/application/ports/invoice.repository.ts
import { Invoice } from '../../domain/invoice.entity';
import type { CursorPage, CursorParams } from './pagination';

export interface FindInvoiceParams {
  tenantId: string;
  id: string;
}

export interface FindInvoiceByStripeIdParams {
  stripeInvoiceId: string;
}

export interface InvoiceRepository {
  findById(params: FindInvoiceParams): Promise<Invoice | null>;
  findByStripeId(params: FindInvoiceByStripeIdParams): Promise<Invoice | null>;
  list(params: CursorParams): Promise<CursorPage<Invoice>>;
  save(invoice: Invoice): Promise<Invoice>;
}

export const INVOICE_REPOSITORY = Symbol('INVOICE_REPOSITORY');
```

### Étape 3 : Use Cases (`core/application/use-cases/`)

Un use case = une seule responsabilité, suit le patron riche (charger/muter → `save` → flush des événements **dans** `runInTransaction` → audit BullMQ **hors** transaction) :

```typescript
// core/application/use-cases/create-invoice.use-case.ts
import { Invoice } from '../../domain/invoice.entity';
import type { AuditGateway } from '../ports/audit-gateway';
import type { DomainEventPublisher } from '../ports/domain-event-publisher';
import type { InvoiceRepository } from '../ports/invoice.repository';
import type { TransactionManager } from '../ports/transaction-manager';
import { publishRecordedEvents } from '../domain-events/publish-recorded-events';

export class CreateInvoiceUseCase {
  constructor(
    private readonly invoiceRepository: InvoiceRepository,
    private readonly auditGateway: AuditGateway,
    private readonly domainEventPublisher: DomainEventPublisher,
    private readonly transactionManager: TransactionManager,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    amountCents: number;
    currency?: string;
    description?: string | null;
    customerEmail?: string | null;
  }): Promise<Invoice> {
    const invoice = await this.transactionManager.runInTransaction(async () => {
      const entity = Invoice.register({
        tenantId: input.tenantId,
        amountCents: input.amountCents,
        currency: input.currency ?? 'usd',
        description: input.description ?? null,
        customerEmail: input.customerEmail ?? null,
      });

      const saved = await this.invoiceRepository.save(entity);
      // The events are recorded on `entity` (the mutated instance); `save`
      // returns a freshly rehydrated instance whose event buffer is empty.
      await publishRecordedEvents(entity, this.domainEventPublisher);
      return saved;
    });

    // Audit is an asynchronous side effect (BullMQ queue) and stays outside the
    // SQL transaction.
    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'CREATE',
      resource: 'invoice',
      payload: { invoiceId: invoice.id, amountCents: invoice.amountCents },
    });

    return invoice;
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
    @InjectRepository(InvoiceEntity)
    private readonly repo: Repository<InvoiceEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<InvoiceEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(InvoiceEntity) : this.repo;
  }

  async findById(params: FindInvoiceParams): Promise<Invoice | null> {
    const row = await this.manager().findOne({
      where: { id: params.id, tenantId: params.tenantId }, // FILTRE TENANT
    });
    return row ? this.toDomain(row) : null;
  }

  async save(invoice: Invoice): Promise<Invoice> {
    const manager = this.manager();

    if (invoice.version === 0) {
      await manager.insert({
        id: invoice.id,
        tenantId: invoice.tenantId,
        stripeInvoiceId: invoice.stripeInvoiceId,
        amountCents: invoice.amountCents,
        currency: invoice.currency,
        status: STATUS_TO_COLUMN[invoice.status],
        description: invoice.description,
        customerEmail: invoice.customerEmail,
        paidAt: invoice.paidAt,
        version: 1,
        createdAt: invoice.createdAt,
        updatedAt: invoice.updatedAt,
      });
    } else {
      const result = await manager.update(
        {
          id: invoice.id,
          tenantId: invoice.tenantId,
          version: invoice.version,
        },
        {
          stripeInvoiceId: invoice.stripeInvoiceId,
          status: STATUS_TO_COLUMN[invoice.status],
          paidAt: invoice.paidAt,
          version: invoice.version + 1,
          updatedAt: invoice.updatedAt,
        },
      );

      // `affected === 0` means the (id, tenantId, version) tuple did not
      // match: an optimistic-lock conflict, or a row that is not visible in
      // this tenant. We fail closed and never leak existence.
      if (result.affected === 0) {
        throw new ConflictError('INVOICE', 'modification concurrente détectée');
      }
    }

    const saved = await manager.findOne({
      where: { id: invoice.id, tenantId: invoice.tenantId },
    });
    if (!saved) {
      throw new InvoiceNotFoundError(invoice.id);
    }
    return this.toDomain(saved);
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

- **Unit** : `core/domain/invoice.entity.spec.ts` (invariants, transitions, idempotence)
- **Unit** : `core/application/use-cases/create-invoice.use-case.spec.ts` (mock les ports)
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

## 11. Patterns — Rich Domain Model (DDD tactique)

### Quand utiliser ce patron

- **Toute nouvelle entité métier** doit suivre ce patron.
- Le **modèle anémique** (données + logique dans les use cases / repositories) est désormais **interdit** pour les entités migrées.
- Entités **encore anémiques** à migrer plus tard : `Tenant`, `SearchDocument` (`Workflow`, `OutboxEntry`, `Invoice`, `Subscription`, `User`, `Project` sont migrées).

### Les 3 responsabilités de l'entité

1. **Comportements (transitions d'état)** : les méthodes explicites sur l'entité portent les transitions autorisées.
2. **Invariants** : les règles métier sont validées dans le domaine et lèvent `DomainError` en cas de violation.
3. **Émission d'événements** : seules les transitions pertinentes appellent `record(...)` via `AggregateRoot`.

### Anatomie d'un agrégat riche

| Élément | Règle |
|---------|-------|
| `extends AggregateRoot` | Obligatoire pour collecter les événements d'entité (framework-free). |
| Constructeur **privé** | Empêche la construction directe non contrôlée. |
| `static create()` | Réhydratation/création tolérante, **sans** émission d'événement, rétrocompatible. |
| Factories métier (`register`/`open`/`subscribe`...) | Seules les transitions de « création métier » pertinentes émettent l'événement de création. |
| Méthodes de transition **idempotentes** | Si déjà dans l'état cible, retourner sans effet et **sans** émettre d'événement (ex. webhook rejoué). |
| `version` | Obligatoire pour le versionnement optimiste multi-tenant (géré par `save`). |
| Invariants en `DomainError` | Codes stables (`INVOICE.INVALID`, `SUBSCRIPTION.INVALID`, `N8N_WORKFLOW.FORBIDDEN`, etc.). |

### Extrait de code réel

```typescript
// apps/api/src/core/domain/aggregate-root.ts
import type { DomainEvent } from './domain-event';

/**
 * Base class for aggregates: behaviour methods record domain events that the
 * application layer flushes (transactional outbox) within the same
 * transaction. Framework-free.
 */
export abstract class AggregateRoot {
  private domainEvents: DomainEvent[] = [];

  protected record(event: DomainEvent): void {
    this.domainEvents.push(event);
  }

  pullDomainEvents(): DomainEvent[] {
    const events = this.domainEvents;
    this.domainEvents = [];
    return events;
  }
}
```

```typescript
// apps/api/src/core/domain/workflow.entity.ts (extrait fidèle au code réel)
import { randomUUID } from 'node:crypto';
import { ForbiddenError } from '../errors/domain-error';
import { AggregateRoot } from './aggregate-root';
import { TenantId } from './tenant.entity';

export type WorkflowId = string;

export class Workflow extends AggregateRoot {
  private constructor(
    public readonly id: WorkflowId,
    public readonly tenantId: TenantId,
    public readonly name: string,
    public readonly n8nWorkflowId: string,
    public readonly webhookUrl: string,
    public readonly eventType: string,
    public readonly createdAt: Date,
    public isActive: boolean,
    public updatedAt: Date,
    public version: number,
  ) {
    super();
  }

  static create(props: {
    id?: WorkflowId;
    tenantId: TenantId;
    name: string;
    n8nWorkflowId: string;
    webhookUrl: string;
    eventType: string;
    isActive?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Workflow {
    const now = new Date();
    return new Workflow(
      props.id ?? randomUUID(),
      props.tenantId,
      props.name,
      props.n8nWorkflowId,
      props.webhookUrl,
      props.eventType,
      props.createdAt ?? now,
      props.isActive ?? true,
      props.updatedAt ?? now,
      props.version ?? 0,
    );
  }

  activate(): void {
    if (this.isActive) {
      return;
    }
    this.isActive = true;
    this.touch();
  }

  deactivate(): void {
    if (!this.isActive) {
      return;
    }
    this.isActive = false;
    this.touch();
  }

  toggle(): void {
    if (this.isActive) {
      this.deactivate();
    } else {
      this.activate();
    }
  }

  assertTriggerable(): void {
    if (!this.isActive) {
      throw new ForbiddenError('N8N_WORKFLOW', 'Workflow is inactive');
    }
  }

  private touch(): void {
    this.updatedAt = new Date();
  }
}
```

### Les événements domaine

- `record({ type, tenantId, occurredAt, payload })` est utilisé par l'agrégat pour collecter les événements.
- Le `tenantId` est **obligatoire** dans chaque événement.
- Le `payload` doit être **minimal et non sensible**.
- Pas d'événement si aucun type au catalogue n'est pertinent (ex. `Invoice.cancel()` n'émet rien).
- **Idempotence** : rejouer une transition déjà appliquée n'émet pas d'événement (cas typique : webhook Stripe rejoué).

### Contrat repository `save(entity)`

- Le repository ne porte **plus** de logique métier : il persiste uniquement.
- `save(entity: Invoice): Promise<Invoice>` :
  - **Insert** si `entity.version === 0` → `version: 1`.
  - **Update optimiste** sinon → `UPDATE ... WHERE { id, tenantId, version }` + `version: entity.version + 1`. Si `affected === 0` → `ConflictError('INVOICE', 'modification concurrente détectée')` (**fail-closed**).
- Le `tenantId` est **toujours** dans les critères d'update (fail-closed multi-tenant).
- Le repository doit recharger/retourner une instance rehydratée (le buffer d'événements de l'instance retournée est vide).
- **Exception documentée** : `findByStripeId` est volontairement **non tenant-scopé** (contrat webhook Stripe).

```typescript
// apps/api/src/infra/persistence/typeorm/invoice.repository.ts (extrait fidèle)
async save(invoice: Invoice): Promise<Invoice> {
  const manager = this.manager();

  if (invoice.version === 0) {
    await manager.insert({
      id: invoice.id,
      tenantId: invoice.tenantId,
      stripeInvoiceId: invoice.stripeInvoiceId,
      amountCents: invoice.amountCents,
      currency: invoice.currency,
      status: STATUS_TO_COLUMN[invoice.status],
      description: invoice.description,
      customerEmail: invoice.customerEmail,
      paidAt: invoice.paidAt,
      version: 1,
      createdAt: invoice.createdAt,
      updatedAt: invoice.updatedAt,
    });
  } else {
    const result = await manager.update(
      {
        id: invoice.id,
        tenantId: invoice.tenantId,
        version: invoice.version,
      },
      {
        stripeInvoiceId: invoice.stripeInvoiceId,
        status: STATUS_TO_COLUMN[invoice.status],
        paidAt: invoice.paidAt,
        version: invoice.version + 1,
        updatedAt: invoice.updatedAt,
      },
    );

    // `affected === 0` means the (id, tenantId, version) tuple did not
    // match: an optimistic-lock conflict, or a row that is not visible in
    // this tenant. We fail closed and never leak existence.
    if (result.affected === 0) {
      throw new ConflictError('INVOICE', 'modification concurrente détectée');
    }
  }

  const saved = await manager.findOne({
    where: { id: invoice.id, tenantId: invoice.tenantId },
  });
  if (!saved) {
    throw new InvoiceNotFoundError(invoice.id);
  }
  return this.toDomain(saved);
}
```

### Patron de use case

**Ordre obligatoire** :

1. **Charger** (tenant-scopé) via le repository.
2. **Muter** via l'agrégat (invariants + transitions + `record`).
3. **`save`** l'entité.
4. **Flush des événements dans `runInTransaction` — uniquement si l'agrégat émet des événements** : appeler `publishRecordedEvents(aggregate, domainEventPublisher)` sur l'**instance mutée** (car `save` renvoie une instance rehydratée au buffer vide). Un agrégat sans événement (ex. `Workflow`) s'arrête à l'étape 3.
5. **Audit / effets de bord BullMQ hors transaction** (`auditGateway.emit`).

```typescript
// apps/api/src/core/application/domain-events/publish-recorded-events.ts
import type { AggregateRoot } from '../../domain/aggregate-root';
import type { DomainEventPublisher } from '../ports/domain-event-publisher';

/**
 * Flushes the domain events recorded on an aggregate to the outbox publisher,
 * preserving order. Framework-free so it can be called from any use case.
 */
export async function publishRecordedEvents(
  aggregate: AggregateRoot,
  publisher: DomainEventPublisher,
): Promise<void> {
  for (const event of aggregate.pullDomainEvents()) {
    await publisher.publish(event);
  }
}
```

```typescript
// apps/api/src/core/application/use-cases/create-invoice.use-case.ts (après)
const invoice = await this.transactionManager.runInTransaction(async () => {
  const entity = Invoice.register({
    tenantId: input.tenantId,
    amountCents: input.amountCents,
    currency: input.currency ?? 'usd',
    description: input.description ?? null,
    customerEmail: input.customerEmail ?? null,
  });

  const saved = await this.invoiceRepository.save(entity);
  // The events are recorded on `entity` (the mutated instance); `save`
  // returns a freshly rehydrated instance whose event buffer is empty.
  await publishRecordedEvents(entity, this.domainEventPublisher);
  return saved;
});

// Audit is an asynchronous side effect (BullMQ queue) and stays outside the
// SQL transaction.
await this.auditGateway.emit({
  tenantId: input.tenantId,
  actorId: input.actorId,
  action: 'CREATE',
  resource: 'invoice',
  payload: { invoiceId: invoice.id, amountCents: invoice.amountCents },
});

return invoice;
```

```typescript
// apps/api/src/core/application/use-cases/toggle-workflow-status.use-case.ts (après)
const workflow = await this.workflowRepository.findById({
  tenantId: input.tenantId,
  id: input.workflowId,
});

if (!workflow) {
  throw new N8nWorkflowNotFoundError(input.workflowId);
}

workflow.toggle();
const saved = await this.workflowRepository.save(workflow);

await this.auditGateway.emit({
  tenantId: input.tenantId,
  actorId: input.actorId,
  action: 'UPDATE',
  resource: 'n8n_workflow',
  payload: { workflowId: saved.id, isActive: saved.isActive },
});

return saved;
```

### Exemple AVANT / APRÈS

#### Workflow (toggle)

**AVANT — code historique (`git show f89d148`) à ne plus reproduire**

```typescript
// core/domain/workflow.entity.ts (anémique)
import { TenantId } from './tenant.entity';

export type WorkflowId = string;

export class Workflow {
  private constructor(
    public readonly id: WorkflowId,
    public readonly tenantId: TenantId,
    public readonly name: string,
    public readonly n8nWorkflowId: string,
    public readonly webhookUrl: string,
    public readonly eventType: string,
    public readonly isActive: boolean,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

  static create(props: {
    id: WorkflowId;
    tenantId: TenantId;
    name: string;
    n8nWorkflowId: string;
    webhookUrl: string;
    eventType: string;
    isActive?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
  }): Workflow {
    const now = new Date();
    return new Workflow(
      props.id,
      props.tenantId,
      props.name,
      props.n8nWorkflowId,
      props.webhookUrl,
      props.eventType,
      props.isActive ?? true,
      props.createdAt ?? now,
      props.updatedAt ?? now,
    );
  }
}
```

```typescript
// infra/persistence/typeorm/workflow.repository.ts (logique métier dans le repo)
async toggleActive(params: ToggleWorkflowParams): Promise<Workflow> {
  try {
    const existing = await this.repo.findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    if (!existing) {
      throw new N8nWorkflowNotFoundError(params.id);
    }

    await this.repo.update(
      { id: params.id, tenantId: params.tenantId },
      { isActive: !existing.isActive },
    );

    const updated = await this.repo.findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    if (!updated) {
      throw new N8nWorkflowNotFoundError(params.id);
    }
    return this.toDomain(updated);
  } catch (error) {
    throw this.mapReadError(error);
  }
}
```

```typescript
// core/application/use-cases/toggle-workflow-status.use-case.ts (double chargement + appel au repo)
const existing = await this.workflowRepository.findById({
  tenantId: input.tenantId,
  id: input.workflowId,
});

if (!existing) {
  throw new N8nWorkflowNotFoundError(input.workflowId);
}

const workflow = await this.workflowRepository.toggleActive({
  tenantId: input.tenantId,
  id: input.workflowId,
});
```

*Extrait simplifié du code historique pour la lisibilité.*

**APRÈS — Workflow riche + `save`**

```typescript
// core/domain/workflow.entity.ts (riche)
toggle(): void {
  if (this.isActive) {
    this.deactivate();
  } else {
    this.activate();
  }
}
```

```typescript
// core/application/use-cases/toggle-workflow-status.use-case.ts (après)
const workflow = await this.workflowRepository.findById({
  tenantId: input.tenantId,
  id: input.workflowId,
});

if (!workflow) {
  throw new N8nWorkflowNotFoundError(input.workflowId);
}

workflow.toggle();
const saved = await this.workflowRepository.save(workflow);
// ...
return saved;
```

#### Invoice (invariants + événements)

**AVANT — code historique (`git show 956a62f^`) à ne plus reproduire**

```typescript
// core/domain/invoice.entity.ts (anémique)
export class Invoice {
  private constructor(
    public readonly id: InvoiceId,
    public readonly tenantId: TenantId,
    public readonly stripeInvoiceId: string | null,
    public readonly amountCents: number,
    public readonly currency: string,
    public readonly status: InvoiceStatus,
    public readonly description: string | null,
    public readonly customerEmail: string | null,
    public readonly paidAt: Date | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

  static create(props: {
    id: InvoiceId;
    tenantId: TenantId;
    amountCents: number;
    currency?: string;
    // ...
  }): Invoice {
    const now = new Date();
    return new Invoice(
      props.id,
      props.tenantId,
      props.stripeInvoiceId ?? null,
      props.amountCents,
      props.currency ?? 'usd',
      props.status ?? InvoiceStatus.DRAFT,
      props.description ?? null,
      props.customerEmail ?? null,
      props.paidAt ?? null,
      props.createdAt ?? now,
      props.updatedAt ?? now,
    );
  }
}
```

**APRÈS — Invoice riche**

```typescript
// core/domain/invoice.entity.ts (extrait)
static register(props: {
  id?: InvoiceId;
  tenantId: TenantId;
  stripeInvoiceId?: string | null;
  amountCents: number;
  currency?: string;
  // ...
}): Invoice {
  if (!Number.isInteger(props.amountCents) || props.amountCents <= 0) {
    throw new DomainError(
      'amountCents must be a positive integer',
      'INVOICE.INVALID',
    );
  }

  const invoice = Invoice.create({ ...props, id: props.id ?? randomUUID() });
  invoice.record({
    type: DOMAIN_EVENT_TYPES.INVOICE_CREATED,
    tenantId: invoice.tenantId,
    occurredAt: new Date().toISOString(),
    payload: {
      invoiceId: invoice.id,
      amountCents: invoice.amountCents,
      currency: invoice.currency,
    },
  });
  return invoice;
}

markPaid(stripeInvoiceId: string, now: Date = new Date()): void {
  if (this.status === InvoiceStatus.PAID) {
    return;
  }
  this.status = InvoiceStatus.PAID;
  this.stripeInvoiceId = stripeInvoiceId;
  this.paidAt = now;
  this.updatedAt = now;
  this.record({
    type: DOMAIN_EVENT_TYPES.INVOICE_PAID,
    tenantId: this.tenantId,
    occurredAt: now.toISOString(),
    payload: { invoiceId: this.id, stripeInvoiceId },
  });
}
```

### Pièges fréquents

- **Logique métier dans le repository** : déplacer les transitions/invariants vers l'entité.
- **Événement publié « à la main » dans le use case** : utiliser `record` dans l'agrégat et `publishRecordedEvents` dans le use case.
- **Appeler `pullDomainEvents()` sur la mauvaise instance** : appeler sur l'**instance mutée** (celle avant `save`), car `save` renvoie une instance rehydratée au buffer vide.
- **`version` oublié dans le `WHERE` de l'update** : indispensable au versionnement optimiste et au fail-closed multi-tenant.
- **Invariant non levé** : toujours vérifier montants/valeurs obligatoires (ex. montant ≤ 0 → `INVOICE.INVALID`).
- **Événement sans `tenantId`** : chaque événement doit obligatoirement porter `tenantId`.
- **`core/` qui importe un framework** : `AggregateRoot` et les entités riches restent **framework-free** (`core/` ne doit jamais importer NestJS, TypeORM, Mongoose, BullMQ, cache-manager).

### Checklist « entité riche »

- [ ] **Constructeur privé** et `extends AggregateRoot`.
- [ ] **`static create()`** sans émission d'événement (réhydratation/création tolérante).
- [ ] **Factory métier** si création métier (ex. `register`) avec émission d'événement.
- [ ] **Invariants** levés dans le domaine (`DomainError` avec code stable).
- [ ] **Transitions** idempotentes, `record(...)` si pertinent.
- [ ] **`version`** présent et géré par `save`.
- [ ] **Port** avec `save(entity): Promise<Entity>`.
- [ ] **Use case** : charger (tenant-scopé) → muter → `save` → `publishRecordedEvents` dans `runInTransaction` → audit hors transaction.
- [ ] **Tests** : invariants, transitions, idempotence.
- [ ] **Réponse API projetée** : jamais exposer `version` ni `domainEvents`.
