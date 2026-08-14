# Workflow événementiel

L'API utilise **Redis + BullMQ** pour les traitements asynchrones.

## Files existantes

| File | Usage | Processor |
|---|---|---|
| `audit` | Journalisation d'audit asynchrone | `AuditProcessor` |
| `email` | Envois d'e-mails (à implémenter) | — |

## Patterns

1. **Publication** : un service (`modules/*`) pousse un job via
   `@InjectQueue(QUEUES.X)` :

```ts
await this.auditQueue.add('audit.record', {
  tenantId, actorId, action, resource,
});
```

2. **Consommation** : un `WorkerHost` (`@Processor`) dans `infra/queue/`
   traite les jobs. Les erreurs de traitement relancent le job (retry BullMQ).

3. **Isolation tenant** : chaque job porte son `tenantId` ; le processor ne
   doit jamais agréger des données de tenants différents.

## Ajouter une file

1. Déclarer la constante dans `@saas/shared` (`QUEUES`).
2. Enregistrer la file dans `QueueModule` (`BullModule.registerQueue`).
3. Créer le processor dans `infra/queue/`.
4. Publier depuis le module métier avec `@InjectQueue`.
5. Tests unitaires sur le processor + scénario.

## Événements de domaine (futur)

Pour les événements métier, utiliser un bus in-process
(`@nestjs/cqrs` ou un EventEmitter interne au `core/`) avant de persister dans
les files Redis pour les traitements lourds.
