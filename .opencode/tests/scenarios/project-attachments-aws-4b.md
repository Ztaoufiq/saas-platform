# Scénario : pièces jointes projet — API/BFF (AWS-4b)

## Contexte

- AWS-4b expose les pièces jointes projet sur
  `/api/v1/projects/:projectId/attachments` (NestJS) et un BFF Next.js.
- `tenantId` vient **toujours** du JWT (`@CurrentUser()`), jamais du body ;
  `projectId` et `attachmentId` sont des UUID validés par `ParseUUIDPipe`.
- Isolation : chaque use case vérifie d'abord que le projet appartient au tenant
  (`ProjectRepository.findById({ tenantId, id: projectId })`), puis le
  repository filtre par `tenantId` **et** `projectId`.
- La clé S3 n'est **jamais** exposée au client : le mapper de réponse omet
  `objectKey` (et `upload.key`).
- `ObjectStorage` est **mocké** en e2e (`overrideProvider(OBJECT_STORAGE)`),
  aucun appel réseau.

## RBAC

| Route | Méthodes | Rôles |
|---|---|---|
| `/projects/:projectId/attachments` | `POST` | owner, admin, member |
| `/projects/:projectId/attachments` | `GET` | owner, admin, member |
| `/projects/:projectId/attachments/:attachmentId/confirm` | `POST` | owner, admin, member |
| `/projects/:projectId/attachments/:attachmentId` | `DELETE` | owner, admin |

`RolesGuard` renvoie désormais une erreur générique
`Authorization.FORBIDDEN` / « Insufficient role » (plus de message Analytics).

## Étapes

### 1. Création (POST)

1. Body `{ fileName, contentType, contentLength, checksumSha256 }` validé par
   `class-validator` : nom/type 1..255, taille entière 1..25 MiB, checksum
   base64 SHA-256 (44 chars).
2. Le nom est assaini côté serveur (`../../report.pdf` → `report.pdf`).
3. `attachmentId` et clé S3 générés côté serveur ; `presignPut` reçoit cet id.
4. Réponse `201` projetée : `attachment` (sans `objectKey`/`version`/
   `domainEvents`) + `upload` (sans `key`) → `{ url, method, headers,
   expiresAt, fileName }`.
5. URL présignée déjà expirée (mock : `X-Amz-Date` passée **ou** `expiresAt`
   passé) → `409 OBJECT_STORAGE.INVALID_REQUEST`, **aucune** ligne PENDING
   persistée. URLs sans paramètre d'expiration supporté : fallback `expiresAt`.

### 2. Liste (GET)

Pagination curseur (`limit` 1..100, `cursor`) tenant+projet-scopée. Les
attachments du tenant B sont invisibles pour A (404 projet).

### 3. Confirmation (POST /confirm)

1. Projet absent du tenant → 404 `Project.NOT_FOUND`.
2. Attachment absent du projet → 404 `ProjectAttachment.NOT_FOUND`.
3. Déjà `ACTIVE` → retour idempotent, **aucun** `head`/`save`.
4. `head` scoped `{ tenantId, projectId, key: objectKey }` :
   - objet absent → `409 PROJECT_ATTACHMENT.OBJECT_MISSING` (pas d'activation) ;
   - taille différente → `409 PROJECT_ATTACHMENT.INTEGRITY` ;
   - content type différent (si fourni) → `409 PROJECT_ATTACHMENT.INTEGRITY` ;
   - sinon `activate()` + `save()` optimiste → `200`, statut `active`.

### 4. Suppression (DELETE)

`owner`/`admin` ; supprime l'objet S3 (idempotent) puis la ligne DB. `member`
→ `403 Authorization.FORBIDDEN`.

### 5. Nettoyage des orphelins

`CleanupExpiredProjectAttachmentsUseCase` (sans route HTTP) : pour un
tenant+projet, liste les PENDING créés avant `now - maxAgeMinutes` (défaut 30)
via `listPendingOlderThan`, supprime l'objet S3 puis la ligne, retourne le
nombre supprimés.

### 6. BFF Next.js

- `GET/POST /api/projects/[id]/attachments`
- `DELETE /api/projects/[id]/attachments/[attachmentId]`
- `POST /api/projects/[id]/attachments/[attachmentId]/confirm`

Validation d'entrée minimale côté BFF (mêmes bornes que l'API), `apiFetch` +
`handleApiError`.

## Attendu

- Tests unitaires verts (use cases, repo, mapper, DTO, RolesGuard).
- E2E : create/list/confirm/delete, isolation tenant B, URL présignée expirée,
  validation taille/checksum, 401 JWT/tenant.
- `typecheck`, `lint`, `build` verts API + web.

## Commandes

```bash
npm test -w @saas/api -- --runInBand
npm run typecheck -w @saas/api
npm run lint -w @saas/api
npm run build -w @saas/api
npm run typecheck -w @saas/web
npm test -w @saas/web
# E2E (nécessite PostgreSQL + Redis)
npm run test:e2e -w @saas/api -- --testPathPattern project-attachments
```
