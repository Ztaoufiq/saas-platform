# Scénario : page web /projects

## Contexte

- Web démarré (`npm run dev`), API démarrée (`npm run dev -w @saas/api`).
- Authentification : cookies `access_token` (httpOnly) et `tenant_id` posés
  après l'échange OAuth2 (`POST /api/auth/exchange`).
- La page `/projects` est serveur : sans `access_token` elle redirige vers
  `/login` ; si `fetchProjects()` renvoie `null` (401 API) elle redirige
  aussi vers `/login`.
- L'utilisateur doit appartenir au tenant dont l'`id` est dans le cookie
  `tenant_id` (header `x-tenant-id` envoyé par `apiFetch`).

## Étapes

1. Visiter `/projects` sans être authentifié : redirection vers `/login`.
2. Se connecter (tenant A), visiter `/projects` : la page affiche « Projets »,
   les liens « Tableau de bord » et « Accueil ».
3. Sans projet : message « Aucun projet pour le moment. ».
4. Créer un projet via le formulaire (nom + slug valides) : le formulaire se
   réinitialise et `router.refresh()` recharge la liste serveur qui affiche le
   nouveau projet (name, slug, description, dates).
5. Créer un projet avec un slug déjà utilisé (même tenant) : l'erreur `409`
   renvoyée par l'API est affichée en rouge (message « Conflit Project : … »).
6. Envoyer un POST direct au route handler avec un slug trop court (ex.
   `curl -X POST http://localhost:3000/api/projects -H 'Content-Type:
   application/json' -d '{"name":"x","slug":"x"}'`) : la réponse renvoie 400
   et le message est affiché en rouge dans le formulaire.
7. Cliquer « Supprimer » sur un projet puis confirmer la boîte de dialogue :
   le projet disparaît après `router.refresh()`.
8. Annuler la boîte de dialogue : rien n'est supprimé.

## Attendu

- Redirection `/login` quand aucun token (étape 1) ou quand l'API répond 401.
- `POST /api/projects` (route handler local) traduit les erreurs API en JSON
  `{ error: string }` avec le bon statut (400/401/404/409) ; 401 →
  `{ error: 'non authentifié' }`.
- `DELETE /api/projects/:id` : idem ; succès → `{ ok: true }`.
- Isolation : un projet du tenant B n'apparaît jamais dans la liste du tenant A.
