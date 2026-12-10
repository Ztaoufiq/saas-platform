# Scénario : pièces jointes projet (AWS-4a — domaine / persistance / use cases)

## Contexte

- AWS-4a est **sans route HTTP** : seuls le domaine `ProjectAttachment`, le port
  `ProjectAttachmentRepository`, l'entité/le repository TypeORM, la migration
  `project_attachments` et les use cases `Create/List/Delete` sont livrés.
- Isolation stricte : chaque lecture/écriture est filtrée par `tenantId` **et**
  `projectId` ; les use cases vérifient d'abord que le projet appartient au
  tenant (`ProjectRepository.findById({ tenantId, id: projectId })`).
- La clé S3 (`tenants/<tenantId>/projects/<projectId>/<attachmentId>`) est
  **toujours construite côté serveur** ; l'`attachmentId` est généré par
  l'entité (use case), jamais accepté du client. `presignPut` reçoit cet id
  serveur et ne génère plus d'UUID interne.
- `ObjectStorage` (S3) est **mocké** dans les tests unitaires : aucun appel
  réseau, aucune credentials.

## Étapes

### 1. Domaine

1. `ProjectAttachment.create({...})` sans `id` → `randomUUID()`, statut
   `pending`, `version = 0`, `updatedAt = createdAt`, aucun événement.
2. `fileName: "../../evil\My Report.pdf"` → `My Report.pdf` (assaini) ;
   `fileName: "   "` → `file`.
3. `objectKey` → `tenants/<tenantId>/projects/<projectId>/<id>`.
4. Invariants `PROJECT_ATTACHMENT.INVALID` : ids/`checksumSha256`/`contentType`
   vides, `contentType > 255`, `contentLength` non entier ou négatif.
5. `activate(now)` : `pending → active` + `updatedAt = now` ; second appel
   idempotent (aucun bump) ; aucun événement domaine.

### 2. Use cases (S3 mocké)

1. **Create** : projet absent → `NotFoundError('Project')`, aucun `presignPut`
   ni `save`. Projet présent → `presignPut` avec
   `{ tenantId, projectId, attachmentId: <id serveur>, ... }`, **avant**
   `repository.save` ; l'id passé à `presignPut` est celui de l'entité.
   Une clé/`attachmentId` injectés côté client sont ignorés.
2. **List** : vérifie l'appartenance du projet, borne `limit` à `1..100`, puis
   `listByProject({ tenantId, projectId, limit })`. Projet absent → 404, aucune
   lecture d'attachments.
3. **Delete** : projet absent → 404 ; attachment absent (mauvais tenant/projet)
   → 404 sans toucher S3 ; sinon `ObjectStorage.delete({ tenantId, projectId,
   key: attachment.objectKey })` **puis** `repository.delete({ tenantId,
   projectId, id })` (S3 idempotent, retry sûr).

### 3. Persistance

1. `findById` filtre `{ id, tenantId, projectId }`.
2. `listByProject` filtre `tenantId` **et** `projectId`.
3. `save` : insert si `version === 0` (`version: 1`) ; update guardé par
   `{ id, tenantId, projectId, version }` + `version + 1` ; `affected === 0`
   → `PROJECT_ATTACHMENT.CONFLICT` (fail-closed, sans fuite d'identifiants) ;
   relecture filtrée tenant+projet.
4. `delete` filtre `{ id, tenantId, projectId }`.
5. UUID malformé (`22P02`) → `BadRequestException`.

### 4. Migration

`1700000000013-AddProjectAttachments` : type enum
`project_attachments_status_enum('pending','active')`, table
`project_attachments` (`tenantId`, `projectId`, `file_name`, `content_type`,
`content_length`, `checksum_sha256`, `status`, `created_at`, `updated_at`,
`version` default 1), index `tenantId` + composite `(tenantId, projectId)` ;
`down` inverse.

## Attendu

- Tous les tests unitaires verts (`npm test -w @saas/api`).
- Aucune route HTTP / controller / DTO HTTP ajouté.
- Aucun import inter-modules (`modules/projects` n'importe que `core/`,
  `infra/`).
- `npm run typecheck -w @saas/api`, `npm run lint -w @saas/api` et
  `npm run build -w @saas/api` verts.

## Commandes

```bash
npm test -w @saas/api -- --runInBand
npm run typecheck -w @saas/api
npm run lint -w @saas/api
npm run build -w @saas/api
```

Suites ciblées :

```bash
npm test -w @saas/api -- --runInBand \
  project-attachment \
  create-project-attachment \
  list-project-attachments \
  delete-project-attachment \
  s3-object-storage
```
