# ADR — Index de connaissances RAG local (Phase 1)

- **Statut** : accepté (Phase 1)
- **Date** : 2026-12-30
- **Périmètre** : `packages/rag` (`@saas/rag`), base PostgreSQL dédiée `rag-postgres`, `.env.example` racine
- **Non couvert** : intégration OpenCode (Phase 3), indexation du code source, infrastructure AWS/Terraform/Helm

## 1. Contexte

Le projet possède une mémoire documentaire structurée sous `.opencode/` (ADR, règles, scénarios, workflows, skills, commandes). Le document `.opencode/docs/rag-strategy.md` propose une récupération à la demande des connaissances documentaires sans charger l'intégralité des fichiers dans le contexte des agents, tout en conservant `rg`/AST pour les recherches exactes dans le code.

La Phase 1 livre un **MVP autonome et testable** : indexation sélective, recherche hybride et évaluation, sans modifier l'API NestJS, le service de recherche, le frontend ni l'infrastructure de production.

## 2. Décisions

### 2.1 Stockage isolé et souveraineté des données

- Nouveau service `rag-postgres` dans `docker-compose.yml` : `pgvector/pgvector:pg16`, port **loopback** `127.0.0.1:5433:5432`, base `rag`, utilisateur `rag`, volume persistant `rag-postgres-data`.
- Zéro accès aux bases métier (`postgres:5432` / `mongo:27017`), zéro migration dans `apps/api/src/migrations`, zéro ressource Terraform/Helm, zéro secret en dur : `POSTGRES_PASSWORD=${RAG_POSTGRES_PASSWORD:-rag_local_dev}`.
- Ce choix évite de mélanger un index documentaire local avec le SaaS multi-tenant (aucun `tenantId` dans les documents indexés, aucune exposition HTTP).

### 2.2 Configuration unique sans duplication

- Docker Compose interpole `${RAG_POSTGRES_PASSWORD:-rag_local_dev}` depuis le `.env` **racine** (chargé automatiquement par Compose).
- Le CLI `@saas/rag` charge **uniquement** ce même `.env` racine via `process.loadEnvFile` (Node 22.23.2), avec priorité `process.env` > `.env` racine > défauts du code.
- **Aucun `packages/rag/.env.example` ni `packages/rag/.env`** : une seule source de vérité documentée dans `.env.example` à la racine. Aucun autre fichier d'environnement n'est chargé automatiquement.

### 2.3 Embeddings locaux et gouvernance du modèle

- Fournisseur par défaut : **`BAAI/bge-m3`** via Ollama local (`POST ${RAG_OLLAMA_URL:-http://127.0.0.1:11434}/api/embed`, corps `{model, input}`, `fetch` natif Node 22 + `AbortSignal.timeout`, 1 retry sur 5xx/réseau, validation stricte de la longueur du vecteur et de la finitude de chaque composante). **1024 dimensions**.
- Alternative documentée : **`intfloat/multilingual-e5-base`**, **768 dimensions**, avec préfixes obligatoires `query: ` / `passage: ` et scores relatifs (à calibrer sur le jeu de référence).
- Aucun provider externe : toute valeur inconnue de `RAG_EMBEDDING_PROVIDER` échoue (fail-closed). Un `RAG_EMBEDDING_MODEL` inconnu exige `RAG_EMBEDDING_DIMENSIONS` explicite ; un `RAG_EMBEDDING_DIMENSIONS` contradictoire avec un modèle connu est refusé.
- **`DeterministicEmbeddingProvider`** est réservé aux tests et à `npm run rag:eval -- --provider deterministic` (hash de tokens reproductible, 768 dimensions) : associé à `InMemoryKnowledgeRepository` (**uniquement** pour `eval`, jamais pour `sync`/`search`/`status`/`rebuild`), il construit un index éphémère depuis le corpus réel et valide le pipeline **sans Ollama ni PostgreSQL**, mais **ne remplace pas** la calibration sémantique avec `bge-m3`.

**Gouvernance modèle/dimensions (invariant critique — jamais de mélange de vecteurs) :**

- `rag_index_meta` (singleton `id = 1`) conserve `embedding_provider`, `embedding_model`, `embedding_dimensions`, `created_at`, `updated_at`.
- `rag_chunks` stocke `embedding vector(1024)` par défaut, ainsi que `embedding_model` et `embedding_dimensions` par chunk.
- `sync`, `search` et `eval` appellent `assertIndexModelMatches(spec, meta)` : toute divergence de provider, modèle ou dimensions lève `EmbeddingModelMismatchError` avec instruction explicite `npm run rag:rebuild`. Une base non initialisée lève `IndexNotInitializedError` (`npm run rag:sync`).
- `rag:rebuild` vide `rag_chunks`, `rag_documents`, `rag_index_meta`, `rag_ignored_documents`, puis exécute `ALTER TABLE rag_chunks ALTER COLUMN embedding TYPE vector($dims) USING NULL::vector($dims)` avant réindexation complète (reconstruction contrôlée sur base locale dédiée).

### 2.4 Périmètre d'indexation et politique unique

Découverte par `git ls-files -z -- .opencode`, puis filtrage par la **politique unique** `src/domain/document-policy.ts` (allowlist + denylist) :

| Groupe | Motif |
|---|---|
| Documentation | `.opencode/docs/*.md` (10 fichiers suivis + cet ADR = 11 une fois commité) |
| Règles | `.opencode/rules/*.md` (4) |
| Workflows | `.opencode/workflows/*.md` (2) |
| Scénarios | `.opencode/tests/scenarios/*.md` (33 fichiers suivis + ce scénario = 34 une fois commité) |
| Skills | `.opencode/skills/*/SKILL.md` (4) |
| Commandes | `.opencode/commands/*.md` (4) |

Total : **60 fichiers suivis éligibles** après commit de cet ADR, du scénario et de `rag-strategy.md` (**57** au moment de l'évaluation initiale, ces 3 fichiers étant alors non suivis). `git ls-files` exclut par construction les fichiers **non suivis par Git** (dont `.opencode/entretien.md`, personnel) ; un fichier suivi mais supprimé du working tree produit un `ENOENT` ignoré par `GitDocumentDiscovery`, ce qui permet à `sync` de retirer ses chunks de l'index.

Exclusions explicites : `TASKS.md`, `session-state.md`, `context.md`, `contexts/*`, `harness.md`, `cheatsheet.md`, `agents/*`, `entretien.md`, `mcp/github.md`, `.env*`, `node_modules`, `dist`, `.local`, `coverage`, `.next`, lockfiles, binaires, code source. `FsDocumentReader` applique à nouveau la politique avant toute lecture.

### 2.5 Parsing, chunking sémantique et sécurité

- `MarkdownParser` : titres ATX (pile de `titlePath`), blocs de code délimités (contenu complet préservé, titres à l'intérieur ignorés), tableaux et listes atomiques, paragraphes.
- `SemanticChunker` : cible 400–800 tokens (`RAG_CHUNK_TOKENS=600`), overlap configurable (`RAG_CHUNK_OVERLAP=80`), approximation `chars / 4`, chevauchement limité à des blocs entiers, **aucune coupure** d'un bloc de code ni d'un tableau. Chaque chunk porte `id` déterministe (SHA-256), `contentHash` (SHA-256 du fichier complet), `documentPath`, `documentTitle`, `sectionTitle`, `titlePath`, `chunkIndex`, `category`, `sourceType`, `lastModified`, `embeddingModel`, `embeddingDimensions`.
- `SecretScanner` exécuté **avant tout embedding** : détecte les vrais secrets (`ghp_`, `github_pat_`, `sk-`, `sk_live_`, `whsec_`, `AKIA`, clé privée PEM, affectations `AWS_SECRET_ACCESS_KEY`/`JWT_SECRET`/… avec valeur réelle à entropie suffisante). Les placeholders (`ghp_...`, `sk_test_...`, `<token>`, `change-me`, `example`), mentions documentaires de noms de variables (« unset », backticks) et identifiants techniques (`TenantGuard`, `PROJECT.CONFLICT`, `23505`, `x-tenant-id`) ne sont **pas** signalés. Un fichier contenant un vrai secret est ignoré, signalé dans `status` (chemin, ligne, règle uniquement — jamais la valeur), et n'est jamais embeddé.

### 2.6 Recherche hybride et seuils

- **Lexical** : `to_tsvector('simple', ...)` colonne générée + **index GIN**, `websearch_to_tsquery('simple', ...)`, `ts_rank_cd`.
- **Sémantique** : pgvector distance cosine `<=>` **exacte, sans index HNSW** (60 fichiers suivis éligibles après commit de la documentation ; 57 lors de l'évaluation initiale).
- **Fusion RRF** : `1 / (k + rank)` avec `RAG_RRF_K` configurable, `matchedMode` (`hybrid` | `lexical` | `semantic`).
- **Filtres métadonnées** : `category`, `documentPath`, `sourceType`, `embeddingModel`, `topK`.
- **Seuils configurables** (aucune valeur arbitraire figée dans le domaine) : `RAG_MIN_RRF_SCORE` (plancher absolu par hit), `RAG_MIN_COSINE_SIMILARITY`, `RAG_MIN_LEXICAL_COVERAGE` (fraction des termes de requête présents), `RAG_MIN_MARGIN` (marge RRF minimale du meilleur hit au-dessus du plancher), `RAG_TOP_K`, `RAG_RRF_K`. Aucun passage ne satisfaisant les portes → `[]`.
- Chaque hit expose sa provenance complète (`documentPath`, `documentTitle`, `sectionTitle`, `titlePath`, `chunkIndex`, `contentHash`, `lastModified`, `category`, `score`, `matchedMode`, `cosineSimilarity`, `lexicalCoverage`). Le contenu récupéré reste une **donnée**, jamais une instruction.

### 2.7 Idempotence et évaluation

- `sync` compare `contentHash` avec `rag_documents`, ignore les fichiers inchangés, supprime les chunks des fichiers modifiés/supprimés/devenus secrets, puis applique `SyncPlan` dans **une seule transaction** (`rag_index_meta` + `rag_documents` + `rag_chunks` + `rag_ignored_documents`). Une erreur d'embedding interrompt avant toute écriture.
- `status` expose modèle, dimensions, compteurs et fichiers ignorés/secrets persistés.
- `eval` exécute 15 questions de référence : Recall@K, Precision@K, MRR, contrôle de provenance, cas « sans réponse → `[]` », et contrôle d'intégrité des documents modifiés/supprimés depuis l'indexation. Le rapport avec `--provider deterministic` (index éphémère en mémoire, **sans Ollama ni PostgreSQL**) valide le **pipeline et la provenance**, pas la pertinence ni l'abstention ; la calibration des seuils avec `bge-m3` réel requiert Ollama + `rag-postgres`.

### 2.8 Architecture

`packages/rag` est framework-free (aucune dépendance OpenCode, NestJS, TypeORM, BullMQ, LangChain) :

- `src/domain` : entités/valeurs, politique documentaire, RRF/seuils, gouvernance modèle, erreurs typées.
- `src/application/ports` : interfaces (`DocumentDiscovery`, `DocumentReader`, `DocumentParser`, `SemanticChunker`, `SecretScanner`, `EmbeddingProvider`, `KnowledgeRepository`) + symboles.
- `src/application/{ingestion,retrieval,evaluation}` : use cases purs, injectés par port.
- `src/infrastructure` : `git ls-files`, filesystem, parser, chunker, scanner, Ollama/déterministe, PostgreSQL (`pg@8.23.0` déjà présent, typage local minimal `pg.d.ts` sans `@types/pg`).
- `src/interfaces/cli.ts` : composition root et commandes `sync|index|status|rebuild|search|eval`.

## 3. Commandes

```bash
cp .env.example .env
docker compose up -d rag-postgres
ollama pull bge-m3
npm run rag:sync
npm run rag:status
npm run rag:search -- "Comment l'isolation multi-tenant est-elle garantie ?"
npm run rag:eval
npm run rag:rebuild
# Validation du pipeline sans Ollama (test uniquement) :
npm run rag:eval -- --provider deterministic
```

Toutes les commandes `rag:*` s'exécutent **depuis l'hôte** : elles ciblent `RAG_DATABASE_URL=postgresql://rag:rag_local_dev@127.0.0.1:5433/rag` (port loopback publié par `rag-postgres`) et `RAG_OLLAMA_URL=http://127.0.0.1:11434`. Si une commande est lancée depuis un conteneur du réseau Docker Compose, surcharger `RAG_DATABASE_URL` (ex. `postgresql://rag:rag_local_dev@rag-postgres:5432/rag`) et `RAG_OLLAMA_URL` en conséquence ; `process.env` prime toujours sur le `.env` racine.

## 4. Conséquences et limites

- **Positif** : index totalement isolé du SaaS, aucune modification de l'infra de production, configuration unique, idempotence transactionnelle, garde-fou anti-secrets et anti-mélange de vecteurs, tests unitaires exécutables sans Docker/Ollama/PostgreSQL.
- **Limites** : `git ls-files` n'indexe pas les fichiers non suivis ; la pertinence réelle dépend de la calibration des seuils avec `bge-m3` (non exécutable dans l'environnement sans Ollama/PostgreSQL) ; `simple` ne fait pas de stemming français (le lexical prime sur les identifiants exacts, le vectoriel sur les synonymes).
- **Suivant** : Phase 3 (exposition au travers d'un point d'intégration OpenCode vérifié) et Phase 4 (calibration `bge-m3` sur le jeu de référence).
