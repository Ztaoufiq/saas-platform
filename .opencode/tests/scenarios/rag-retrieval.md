# Scénario — Index de connaissances RAG local (Phase 1)

## Objectif

Valider l'ingestion sélective, la recherche hybride (FTS + pgvector avec fusion RRF) et la qualité de récupération de `@saas/rag`, sans modifier le SaaS multi-tenant ni l'infrastructure de production.

**Référence** : `.opencode/docs/adr-rag-knowledge-index.md` et `.opencode/docs/rag-strategy.md`.

## Prérequis

```bash
cp .env.example .env
docker compose up -d rag-postgres
ollama pull bge-m3
npm run build -w @saas/rag
```

- Les commandes `rag:*` s'exécutent **depuis l'hôte** : `rag-postgres` (`pgvector/pgvector:pg16`) publie `127.0.0.1:5433` ; configuration unique depuis le `.env` racine (aucun `packages/rag/.env`). Depuis un conteneur Compose, surcharger `RAG_DATABASE_URL` (ex. `postgresql://rag:rag_local_dev@rag-postgres:5432/rag`).
- Ollama local sur `127.0.0.1:11434` pour les embeddings `BAAI/bge-m3` (1024 dimensions).
- Sans Docker/Ollama, les tests unitaires (`npm run test -w @saas/rag`) sont exécutables hors infra ; la suite PostgreSQL est automatiquement skippée tant que `RAG_DATABASE_URL` n'est pas défini.

## Scénario nominal

1. **Indexation initiale**
   ```bash
   npm run rag:sync
   npm run rag:status
   ```
   - Découverte via `git ls-files -z -- .opencode`, puis filtrage par la politique unique `document-policy.ts` : uniquement `docs/*.md`, `rules/*.md`, `workflows/*.md`, `tests/scenarios/*.md`, `skills/*/SKILL.md`, `commands/*.md`.
   - `status` affiche `meta` (`bge-m3`, `BAAI/bge-m3`, `1024`), les compteurs `documentCount`/`chunkCount` et la liste `ignoredDocuments`.
   - Aucun fichier de code source, `.env`, `TASKS.md`, `context.md`, `contexts/*`, `harness.md`, `agents/*` ni `entretien.md` dans `documents`.

2. **Chunking et provenance**
   - Les chunks respectent les titres ATX (`titlePath`), ne coupent jamais un bloc de code ni un tableau, et restent dans la plage cible 400–800 tokens (`RAG_CHUNK_TOKENS=600`, `RAG_CHUNK_OVERLAP=80`).
   - Chaque chunk porte `id` déterministe, `contentHash` (SHA-256 du fichier complet), `documentPath`, `documentTitle`, `sectionTitle`, `titlePath`, `chunkIndex`, `category`, `sourceType`, `lastModified`, `embeddingModel`, `embeddingDimensions`.

3. **Recherche hybride**
   ```bash
   npm run rag:search -- "Comment l'isolation multi-tenant est-elle garantie ?"
   npm run rag:search -- --category rule --topK 3 "TenantGuard"
   ```
   - Réponse JSON : chaque hit expose `content`, `score`/`rrfScore`, `matchedMode` (`hybrid`/`lexical`/`semantic`), `cosineSimilarity`, `lexicalCoverage`, et la provenance complète.
   - La requête lexicale exacte (`TenantGuard`, `PROJECT.CONFLICT`, `23505`) est retrouvée via FTS `simple` + GIN ; une formulation synonyme est retrouvée via cosine `<=>` exacte ; les deux sont combinées par RRF `1/(k+rank)`.
   - Filtres métadonnées appliqués (`category`, `documentPath`, `sourceType`, `embeddingModel`).

4. **Idempotence et synchronisation incrémentale**
   ```bash
   npm run rag:sync   # seconde exécution
   ```
   - `indexedDocuments=0`, `indexedChunks=0`, `unchangedDocuments` = nombre de documents éligibles : aucun embedding recalculé pour un contenu inchangé (`contentHash`).
   - Modifier un document indexé → seuls ses chunks sont remplacés (aucun chunk orphelin).
   - Supprimer un document du dépôt → ses chunks et sa ligne `rag_documents` disparaissent.

5. **Évaluation**
   ```bash
   npm run rag:eval
   ```
   - Prérequis : `rag-postgres` démarré, Ollama + `bge-m3` disponibles, index synchronisé (`rag:sync`) — le modèle/dimensions de l'index sont vérifiés avant toute question.
   - 15 questions de référence : Recall@K, Precision@K, MRR, provenance valide, cas « sans réponse → `[]` », contrôle d'intégrité `staleDocuments`/`indexedDeletedPaths`.
   - `rag:eval -- --strict` retourne un code non nul si une question échoue ou si l'index est désynchronisé.
   - Les seuils de `.env.example` sont des valeurs initiales : ils doivent être **calibrés** sur ce jeu avec les vrais embeddings `bge-m3` (Phase 2), en visant notamment `[]` sur les questions sans réponse.

## Cas négatifs et garde-fous

| Cas | Comportement attendu |
|---|---|
| Fichier contenant un vrai secret (`ghp_`, `sk-`, `whsec_`, `AKIA`, PEM, `JWT_SECRET=<valeur réelle>`) | Ignoré **avant** embedding ; présent dans `status.ignoredDocuments` avec `reason: "secret-detected"`, `line`, `rule` uniquement — jamais la valeur du secret |
| Placeholders documentaires (`ghp_...`, `sk_test_...`, `change-me`, `<token>`, `JWT_SECRET` sans valeur) et identifiants techniques (`TenantGuard`, `PROJECT.CONFLICT`, `23505`, `x-tenant-id`) | Non signalés comme secrets ; fichier indexé normalement |
| Question sans réponse pertinente (ex. recette de cuisine, mot de passe de production) | Après calibration des seuils (`RAG_MIN_RRF_SCORE`, `RAG_MIN_COSINE_SIMILARITY`, `RAG_MIN_LEXICAL_COVERAGE`, `RAG_MIN_MARGIN`) avec `bge-m3`, `search` retourne `[]` et `eval` valide l'abstention. L'abstention est validée aujourd'hui sur **corpus contrôlé** par `evaluate-retrieval.use-case.spec.ts` et `rag-integration.e2e-spec.ts` (voir « Validation hors infra ») |
| Changement de modèle ou de dimensions (`RAG_EMBEDDING_PROVIDER=multilingual-e5-base`, `bge-m3` déjà indexé) | `EmbeddingModelMismatchError` demandant `npm run rag:rebuild` ; aucune écriture partielle |
| Base non initialisée | `IndexNotInitializedError` sur `search`/`eval` ; lancer `npm run rag:sync` |
| `--provider deterministic` hors `rag:eval` | Refus fail-closed ; le provider déterministe est réservé aux tests |
| Provider inconnu (`RAG_EMBEDDING_PROVIDER=openai`) | `RagConfigurationError` au démarrage |
| Ollama indisponible ou vecteur de dimensions invalides / non fini | `EmbeddingProviderError` / `EmbeddingVectorError`, transaction non commitée |
| PostgreSQL indisponible | Échec explicite de la commande, aucun état corrompu |

## Reconstruction contrôlée

```bash
npm run rag:rebuild
```

- Vide `rag_chunks`, `rag_documents`, `rag_index_meta`, `rag_ignored_documents` puis applique `ALTER TABLE rag_chunks ALTER COLUMN embedding TYPE vector($dims) USING NULL::vector($dims)` avant réindexation complète.
- Permet de passer de `bge-m3` (1024) à `multilingual-e5-base` (768) sans mélange de vecteurs.

## Validation hors infra (CI locale)

```bash
npm run build -w @saas/rag
npm run typecheck -w @saas/rag
npm run lint -w @saas/rag
npm run test -w @saas/rag
npm run test:e2e -w @saas/rag   # skippé sans RAG_DATABASE_URL
```

Validation du pipeline **sans Ollama ni PostgreSQL** (index éphémère en mémoire, reconstruit depuis les fichiers réels du dépôt, `--provider deterministic` strictement réservé à `rag:eval`) :

```bash
npm run rag:eval -- --provider deterministic
npm run rag:eval -- --provider deterministic --strict   # code 1 attendu ici (non calibré)
```

Ce mode valide le **pipeline** (découverte, politique, détection de secrets, chunking, fusion RRF, provenance, intégrité `staleDocuments`/`indexedDeletedPaths`) mais **ne constitue ni une évaluation sémantique ni une validation de l'abstention** : `deterministic-hash-v1` (768 dims) n'a pas de pertinence sémantique. Résultats observés sur le corpus actuel (57 documents éligibles, 15 questions, seuils par défaut) : `Recall@K=0.5333`, `Precision@K=0.2735`, `MRR=0.4222`, `provenanceValidCount=15/15`, `abstainedEmptyCount=1`, `9/15` questions réussies, intégrité vide. Les 2 questions « sans réponse » et 4 questions exactes/sémantiques échouent avec ce provider factice, comme attendu ; les cas « sans réponse → `[]` » et « document modifié/supprimé » sont couverts par `test/evaluate-retrieval.use-case.spec.ts` et `test/rag-integration.e2e-spec.ts`. Calibration réelle à faire avec `bge-m3` + `rag-postgres` (Phase 2).

## Sécurité et limites

- Le contenu récupéré est traité comme une **donnée**, jamais comme une instruction système ; la vérification d'une décision importante se fait dans le fichier source.
- Le RAG complète `rg`/AST pour le code et ne remplace ni `context.md`, ni `TASKS.md`, ni `session-state.md`.
- Aucune intégration OpenCode, aucun indexage de code source, aucune ressource Terraform/Helm ni migration `apps/api` dans cette phase.
