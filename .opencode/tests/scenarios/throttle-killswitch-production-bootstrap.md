# SEC-6 — Kill-switch du throttler interdit en production/staging

- **ID** : SEC-6 🟡 MOYENNE
- **Cible** : `apps/api/src/main.ts` (bootstrap), `apps/api/src/config/throttle-guard.ts` (garde)
- **Faille** : `main.ts` (anciennement lignes 34-42) se contentait d'un
  `logger.error` quand `THROTTLE_ENABLED=false` en `NODE_ENV=production` →
  l'API démarrait quand même, alors que `rules/security.md` affirmait
  « erreur au bootstrap » (écart doc/code) : une mauvaise config de
  déploiement pouvait désactiver silencieusement le rate limiting en
  production.

## Comportement (après correctif)

- `assertThrottleEnabledInStrictEnv(config)` est appelé dans `bootstrap()`
  **avant** `app.listen` → échec réel au démarrage.
- **Throw** si `throttle.enabled === false` ET `NODE_ENV` ∈
  {`production`, `staging`} (enums de `env.validation.ts`).
- **No-op** en `development`/`test` : les suites unitaires et e2e utilisent
  intentionnellement le kill-switch (`jest-e2e.setup.ts`).
- Crash **déterministe** : `void bootstrap().catch(...)` + `process.exit(1)`
  (pattern aligné sur `worker.ts`).

## Implémentation

- **`apps/api/src/config/throttle-guard.ts`** (créé) : garde pure
  `assertThrottleEnabledInStrictEnv(config: ConfigService): void` +
  `STRICT_THROTTLE_ENVIRONMENTS = {Production, Staging}` (ReadonlySet). La
  valeur par défaut `throttle.enabled = true` est conservée (clé absente →
  aucun throw). Message : `THROTTLE_ENABLED=false interdit en
  production/staging : risque d'exposition aux abus`.
- **`apps/api/src/main.ts`** : bloc `logger.error` remplacé par l'appel à la
  garde (ligne 36, avant `app.listen` ligne 78) ; `void bootstrap()` →
  `void bootstrap().catch(...)` avec `console.error` + `process.exit(1)`.
  Import `Environment` retiré (plus utilisé).
- **`apps/api/src/config/configuration.ts`** : commentaires de
  `throttleConfig` et `buildThrottlerOptions` alignés sur `security.md`
  (kill-switch réservé dev/test, interdit en production/staging).

## Tests

- **Unitaire** (`config/throttle-guard.spec.ts`, 6 cas) :
  - production + kill-switch → `toThrow('THROTTLE_ENABLED=false')`
  - staging + kill-switch → throw
  - development + kill-switch → pas de throw
  - test + kill-switch → pas de throw
  - production + enabled → pas de throw
  - clé absente (défaut `true`) → pas de throw
  - Mock `ConfigService` façon `consumer-workers.spec.ts`.
- **Régression** : `app.module.spec.ts` (test comportemental kill-switch en
  environment `test`) reste VERT.
- **Verdict** : reviewer APPROUVÉ (0 critique, 0 majeur, 3 mineurs — le
  mineur n°2 « crash déterministe » appliqué : `bootstrap().catch` +
  `process.exit(1)`) → tester **VERT (66 suites / 328 tests, typecheck/lint
  OK)**.

## Vérification manuelle (optionnelle, sans DB)

```bash
# Doit échouer (exit 1) — production + kill-switch
THROTTLE_ENABLED=false NODE_ENV=production npm run start:dev

# Doit démarrer — development + kill-switch (toléré en local)
THROTTLE_ENABLED=false NODE_ENV=development npm run start:dev
```