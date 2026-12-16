# AWS-11 — OpenSearch production (HA, TLS, least privilege, templates/ISM)

- **Tâche** : AWS-11 (dépend de AWS-0/AWS-7)
- **Cibles** :
  - `infra/terraform/opensearch.tf`, `variables.tf`, `outputs.tf`, `README.md`
  - `scripts/opensearch-bootstrap.sh`
  - `apps/search/src/config/search-config.ts` (+ `.spec.ts`), `.env.example`
  - `apps/search/src/infra/search/elasticsearch-config.ts` (+ `.spec.ts`, `.tls.spec.ts`)
  - `apps/search/src/infra/search/elasticsearch.mappings.ts` (+ `.spec.ts`)
  - `apps/search/src/infra/search/elasticsearch.module.ts` (+ `.spec.ts`)
  - `apps/search/src/infra/search/elasticsearch-index.repository.spec.ts`
  - `apps/search/src/infra/search/elasticsearch-query.repository.spec.ts`

## Comportement

### Terraform

- `aws_opensearch_domain` : `opensearch_instance_count` défaut 3 (multi-AZ),
  dedicated masters (`dedicated_master_*`), `snapshot_options`, chiffrement au
  repos + node-to-node + HTTPS/TLS 1.2, FGAC (internal user DB).
- **Deletion protection** : `lifecycle { prevent_destroy = true }` (littéral
  statique requis par Terraform).
- Secrets Manager : `<name>/opensearch-admin` (master, admin only) et
  `<name>/opensearch` (utilisateur applicatif lease privilege, expose
  `ELASTICSEARCH_URL/USER/PASS/INDEX/TLS_REJECT_UNAUTHORIZED`) ; CA hors secret
  (`ELASTICSEARCH_TLS_CA_PATH`). Aucun mot de passe en output.
- `scripts/opensearch-bootstrap.sh` : rôle `saas_search_app` limité au pattern
  d'index (data read/write + refresh/create/mapping/exists), **pas** de
  `cluster:*`, **pas** d'`indices:admin/delete` ; internal user + role mapping
  idempotents ; échec HTTP = sortie non nulle (aucun succès silencieux).

### Search (adaptateur)

- TLS/CA : `ELASTICSEARCH_TLS_CA_PATH` (prioritaire) / `ELASTICSEARCH_TLS_CA`,
  `ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED` (défaut true) ; défaut dev
  `http://localhost:9200` sans TLS.
- Template d'index `<index>_template` (pattern `<index>*`, shards/replicas/
  refresh configurables) + création d'index si absent (race tolérée).
- ISM **optionnel** (`ELASTICSEARCH_ISM_ENABLED`, défaut false) :
  `<index>_lifecycle`, rétention `ELASTICSEARCH_ISM_RETENTION_DAYS` ; échec
  plugin capturé (warn) sans casser le boot.
- Isolation tenant : `search` et `countByTenant` imposent `term: { tenantId }`.

## Scénarios de test

1. **Isolation tenant** : `bool.must` contient `{ term: { tenantId } }`
   (search) et `countByTenant` filtre `term: { tenantId }`.
2. **Template** : nom/pattern dérivés de l'index, settings appliqués,
   création d'index seulement si absent, race `resource_already_exists`.
3. **Template best-effort** : l'échec `putIndexTemplate` remonte via
   `onTemplateError` mais l'index est créé.
4. **TLS/CA** : path prioritaire sur inline, erreur contextualisée si fichier
   illisible, options client (pas de `tls` en http local).
5. **Validation env** : defaults (TLS reject true, ISM false, shards 1,
   replicas 1, refresh `1s`, retention 365), parsing, refresh interval
   invalide rejeté.
6. **ISM** : appliqué uniquement si activé, échec plugin = warn sans crash.
7. **Script bootstrap** : `bash -n`, préflight curl/jq, pas de `cluster:*` /
   `indices:admin/delete`, sortie non nulle en cas d'échec.

## Vérification

```bash
cd apps/search && env -u ELASTICSEARCH_URL npx jest --silent
cd apps/search && npm run typecheck && npm run lint
bash -n scripts/opensearch-bootstrap.sh
```

Terraform/Helm : validation statique uniquement (binaires absents localement) ;
pas de cluster OpenSearch réel (TLS/FGAC/ISM live non testés).
