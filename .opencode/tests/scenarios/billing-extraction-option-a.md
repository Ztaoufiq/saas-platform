# Scénario : Extraction Facturation — Option A (bounded context dans le monolithe)

## Contexte

- Monolithe `apps/api` : module billing (core/domain + application + infra +
  modules), PostgreSQL, outbox transactionnel, files BullMQ (`events`,
  `n8n`, `audit`).
- Le contrat billing vit désormais dans `packages/shared`
  (`types/billing.ts`, `types/billing-events.ts`).
- Les tests e2e existants (`invoices.e2e-spec.ts`, `analytics.e2e-spec.ts`)
  ne doivent pas être cassés : les tables `invoices`/`subscriptions` restent
  dans le monolithe et `AnalyticsService` continue de les lire en SQL brut.

## Objectif

Faire du billing un vrai « bounded context » avec un **contrat partagé** dans
`packages/shared`, et faire du **webhook Stripe un vrai producteur
d'événements** : tous les changements billing sont émis via l'outbox
transactionnel (fan-out `events` + `n8n`), sans service séparé, sans nouvelle
DB ni nouvelle file BullMQ.

## Étapes

### 1. Contrat partagé (`packages/shared`)

1. `InvoiceId`/`SubscriptionId`, `InvoiceStatus`, `SubscriptionStatus`,
   `InvoiceContract`, `SubscriptionContract` dans `types/billing.ts`.
2. `BILLING_EVENT_TYPES` (`invoice.created/paid/failed`,
   `subscription.created/updated/deleted`), payloads typés et `BillingEvent`
   dans `types/billing-events.ts`.
3. `types/index.ts` re-exporte les deux fichiers (ESM, extensions `.js`).
4. Vérifier la correction de la typo contractuelle : `planId: string;`.

### 2. Alignement `core/domain` sur le contrat

1. `invoice.entity.ts` / `subscription.entity.ts` importent les value types
   depuis `@saas/shared` et les **ré-exportent** (rétrocompat pour les ports
   et use cases qui importent depuis ces entités). Les classes `Invoice` /
   `Subscription` restent dans le domaine.
2. `domain-event.ts` : `DOMAIN_EVENT_TYPES` merge `BILLING_EVENT_TYPES` de
   shared → expose `INVOICE_FAILED`, `SUBSCRIPTION_UPDATED`,
   `SUBSCRIPTION_DELETED` en plus des types existants.

### 3. Webhook Stripe = producteur d'événements complet

1. `handleInvoiceFailed` : `updateStatus(FAILED)` + `publish(INVOICE_FAILED)`
   dans `runInTransaction` (atomicité).
2. `handleSubscriptionUpdated` : `updateStatus(...)` +
   `publish(SUBSCRIPTION_UPDATED)` dans `runInTransaction`.
3. `handleSubscriptionDeleted` : `updateStatus(CANCELLED)` +
   `publish(SUBSCRIPTION_DELETED)` dans `runInTransaction`.
4. L'audit et les side-effects asynchrones restent hors transaction.

### 4. Gestion réelle des subscriptions

1. `CreateSubscriptionUseCase` : crée la subscription + publie
   `subscription.created` dans `runInTransaction` + audit hors transaction.
2. `POST /api/v1/billing/subscriptions` protégé `JwtAuthGuard, TenantGuard`,
   délègue au use case.
3. `CreateSubscriptionDto` actif (validation `planId` requis string,
   `stripeCustomerId` optionnel).

## Attendu

- `packages/shared` build/typecheck OK (single source of truth billing).
- Tous les événements billing (`invoice.created/paid/failed`,
  `subscription.created/updated/deleted`) émis via l'outbox atomique.
- Analytics et e2e existants inchangés (tables conservées dans le monolithe).
- `DOMAIN_EVENT_TYPES.INVOICE_CREATED/.INVOICE_PAID/.SUBSCRIPTION_CREATED`
  toujours présents (rétrocompat).

## Commandes

```bash
npm run build -w @saas/shared
npm run typecheck && npm run lint
npm test -w @saas/api            # unit (webhook, create-subscription, ...)
npm run typecheck -w @saas/api && npm run lint -w @saas/api
# e2e (nécessite Docker) :
docker compose up -d postgres redis && npm run test:e2e -w @saas/api -- billing
```
