---
name: api-caller
description: Appel et validation des endpoints de l'API NestJS. Utiliser pour tester les routes (curl/httpie), vérifier les statuts HTTP, les payloads, l'authentification JWT et le multi-tenant (header x-tenant-id).
---

# Appel API

## Contexte

L'API tourne sur `http://localhost:3001/api/v1` (voir `.env.example` de
`apps/api`). Documentation Swagger : `http://localhost:3001/api/docs`.

## Authentification

- Récupérer un token via le flux OAuth2 :
  `GET /api/v1/auth/login` (redirection vers le fournisseur).
- Pour tester directement : générer un JWT signé avec la même clé
  (`JWT_SECRET`) et le passer en `Authorization: Bearer <token>`.

## Multi-tenant

- Toute route protégée exige le header `x-tenant-id`.
- Exemple :

```bash
curl -s http://localhost:3001/api/v1/users/me \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID"
```

## Contrôles

- Statut HTTP attendu (2xx, 400 validation, 401 non authentifié, 404).
- Format des réponses (`data`/`error`).
- Isolation : un tenant A ne doit jamais voir les données du tenant B.
