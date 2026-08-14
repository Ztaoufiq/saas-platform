---
name: db-query
description: Requêtes vers les bases du projet (PostgreSQL via TypeORM/psql et MongoDB via Mongoose). Utiliser pour comprendre les données, vérifier l'isolation multi-tenant, valider des index ou déboguer des anomalies.
---

# Requêtes base de données

## Contexte

- **PostgreSQL** (TypeORM) : tenants, users. URL locale :
  `postgresql://saas:saas@localhost:5432/saas`.
- **MongoDB** (Mongoose) : documents (audit_logs). URL locale :
  `mongodb://localhost:27017/saas`.
- **Redis** : cache et files BullMQ (`redis://localhost:6379`).

## PostgreSQL (psql)

```bash
psql postgresql://saas:saas@localhost:5432/saas -c "SELECT * FROM tenants;"
psql postgresql://saas:saas@localhost:5432/saas -c "\d users"
```

## MongoDB (mongosh)

```bash
mongosh mongodb://localhost:27017/saas --eval "db.audit_logs.find().limit(5)"
```

## Vérifications d'isolation multi-tenant

```sql
-- Un user du tenant A ne doit jamais appartenir au tenant B
SELECT tenant_id, count(*) FROM users GROUP BY tenant_id;
```

```js
// Vérifier qu'un index sur tenantId existe
mongosh mongodb://localhost:27017/saas \
  --eval "db.audit_logs.getIndexes()"
```

## Règles

- Lire uniquement (sauf demande explicite de migration).
- Ne jamais exposer de données réelles dans les réponses.
- Les requêtes sont des commandes locales, pas de service en production.
