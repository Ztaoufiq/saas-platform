# Scénario — Login OAuth2 : API inaccessible (retour utilisateur clair)

Cible : Web (Vitest — composant client `oauth-login-client.tsx`).

## Contexte

- Page `/login` : le lien « Se connecter avec OAuth2 » pointe vers
  `apiUrl('/auth/login')` (défaut `http://localhost:3001/api/v1/auth/login`).
- Avant UX-1 : clic → navigation directe vers l'API. Si l'API est down (port
  fermé), le navigateur attend une connexion TCP infinie → page « sans réponse »,
  aucun retour utilisateur.
- Après UX-1 : un composant client (`'use client'`) intercepte le clic, ping
  l'API via `GET /health` (publique, `@SkipThrottle`), puis navigue ou affiche
  une erreur FR explicite.

## Étapes

1. Charger `/login` sans JavaScript → le lien `<a href={apiUrl('/auth/login')}>`
   natif est rendu (SSR), navigation classique possible.
2. Clic avec JS actif :
   a. `preventDefault()`, garde synchrone `useRef` (double-clic même tick = 1 ping).
   b. `fetch(apiUrl('/health'), { signal })` — `AbortController` + timeout 4 s
      (timer nettoyé dans `finally`).
   c. **Toute réponse HTTP** (n'importe quel statut) → `window.location.assign(loginUrl)`
      : la navigation classique conserve le cookie httpOnly `oauth_state` posé par
      la 302 de `GET /auth/login`.
   d. **Rejet** (réseau `TypeError`, timeout/abort) → message FR affiché sous le
      lien : « API inaccessible : impossible de joindre l'API (URL). Vérifiez que
      le backend NestJS est démarré (ex. `nc -z <host> <port>`) puis réessayez. » —
      URL et commande `nc` dérivées de `apiBaseUrl()`.
3. Pendant le check : libellé « Connexion… », `aria-disabled`, opacité réduite.

## Attendu

- API joignable → redirection vers l'API (flux OAuth2 inchangé).
- API injoignable → message d'erreur clair, aucune attente infinie, lien réactivé.
- Sans JS → comportement historique intact (navigation native).
- Aucun secret exposé (`NEXT_PUBLIC_*` publique uniquement).

## Commandes

```bash
nc -z 127.0.0.1 3001      # API joignable ?
tail -f /tmp/opencode/start-services/api.log   # bootstrap API (ECONNREFUSED 5432 si DB absente)
npm run test -w @saas/web # 14 suites / 79 tests
npx vitest run src/app/login --repeat 5        # stabilité spec login (si supporté)
```