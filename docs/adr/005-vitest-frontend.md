# ADR-005 : Vitest pour les tests frontend

## Statut

Accepté

## Contexte

Le frontend Next.js (`apps/web`) n'avait aucun test. Il fallait choisir
un framework de test unitaire adapté à Next.js + React 19 + ESM.

## Décision

Nous utilisons **Vitest** (plutôt que Jest) pour les tests frontend :

```typescript
// vitest.config.ts
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.ts', 'src/**/*.spec.tsx'],
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
});
```

### Couverture
- **Lib utilities** : api.ts, auth.ts, members.ts, projects.ts
- **BFF route handlers** : exchange, refresh, members, projects
- **Composants** : (futur) MembersClient, ProjectsClient, CallbackPage

## Conséquences

### Positives
- Plus rapide que Jest ( architecture ESM native)
- Meilleure compatibilité avec Next.js 15 + React 19
- Configuration minimale (pas de transform needed)
- API compatible Jest (describe/it/expect) → migration facile si nécessaire

### Négatives
- Écosystème plus petit que Jest (moins de plugins)
- Dépendance supplémentaire

## Alternatives considérées

1. **Jest** : rejeté — plus lent, gestion ESM plus complexe, configuration lourde
2. **Playwright** (e2e uniquement) : considéré pour le futur, pas pour les tests unitaires
3. **Cypress** : rejeté — trop lourd pour des tests unitaires
