# Automatisation du Développement par Agents IA

## Présentation Tech Lead — React/Node.js

> Plateforme SaaS multi-tenant avec orchestration d'agents IA pour le développement logiciel

---

## 1. Contexte du Projet

| Composant | Stack |
|-----------|-------|
| **Frontend** | Next.js 15 (App Router) + React 19 + TypeScript strict |
| **Backend** | NestJS 11 + Clean Architecture + SOLID |
| **Base de données** | PostgreSQL (TypeORM) + MongoDB (Mongoose) + Redis (BullMQ) |
| **Auth** | OAuth2 Authorization Code + JWT |
| **Infra** | AWS (EKS, RDS, DocumentDB, ElastiCache) via Terraform + Helm |
| **CI/CD** | GitLab CI → Docker → Amazon ECR |
| **Orchestration** | OpenCode — 4 agents, 3 skills, 3 règles, 9 scénarios de test |

---

## 2. Architecture des Agents

```
                     ┌──────────────────┐
                     │   👤 Utilisateur  │
                     └────────┬─────────┘
                              │
                     ┌────────▼─────────┐
                     │  🎯 ORCHESTRATOR │  Agent principal
                     │  (planifie,      │  Lecture + Écriture
                     │   délègue,       │
                     │   valide)        │
                     └──┬─────┬─────┬──┘
                        │     │     │
              ┌─────────▼┐ ┌─▼─────▼─┐ ┌──────────┐
              │ 📝 CODE  │ │🔍REVIEW │ │🧪 TESTER │
              │  GEN     │ │  ER     │ │          │
              │(implé-   │ │(SOLID,  │ │(tests    │
              │mente +   │ │archi,   │ │unit +    │
              │tests)    │ │sécurité)│ │e2e)      │
              └──────────┘ └─────────┘ └──────────┘
```

### Rôles et responsabilités

| Agent | Responsabilité | Droits | Langue |
|-------|---------------|--------|--------|
| **Orchestrator** | Analyse la demande, planifie en tâches SOLID, délègue, valide le résultat final | Lecture + Écriture | Français |
| **Codegen** | Implémente le code en respectant Clean Architecture + SOLID + multi-tenant | Lecture + Écriture | Code en anglais |
| **Reviewer** | Relit le code, vérifie architecture, SOLID, sécurité, isolation multi-tenant | **Lecture seule** | Français |
| **Tester** | Écrit les tests unitaires et e2e, exécute les suites, valide les résultats | Exécution | Français |

### Principe fondamental

> **Aucun code n'est commit sans l'approbation des trois agents (Codegen + Reviewer + Tester).**
> Le Reviewer ne modifie jamais le code — il signale les problèmes avec une sévérité et une correction proposée.

---

## 3. Pipeline de Développement (6 étapes)

```
┌──────────┐   ┌──────────┐   ┌──────────────┐   ┌──────────┐   ┌──────────┐   ┌──────────┐
│ 1. PLAN  │──▶│2. GÉNÉRER│──▶│3. VÉRIFIER   │──▶│ 4. REVIEW│──▶│ 5. TEST  │──▶│6. LIVRER │
│          │   │          │   │   technique   │   │          │   │   e2e    │   │          │
│Orchestr. │   │ Codegen  │   │ lint→check→   │   │ Reviewer │   │ Tester   │   │ Commit + │
│analyse   │   │ code +   │   │ test→build   │   │ valide   │   │ exécute  │   │ MR/PR    │
│& scope   │   │ tests    │   │              │   │ (ou refuse│   │ scenarios│   │          │
└──────────┘   └──────────┘   └──────────────┘   │  → étape2)│   └──────────┘   └──────────┘
                                                  └──────────┘
```

### Étapes détaillées

| Étape | Agent | Action | Critère de passage |
|-------|-------|--------|-------------------|
| **1. Planning** | Orchestrator | Lit les contextes et règles, découpe en tâches SOLID | Plan validé |
| **2. Génération** | Codegen | Implémente le code + tests unitaires + scénario | Code compile |
| **3. Vérification** | Automatique | `lint` → `typecheck` → `test` → `build` | Tous les tests verts |
| **4. Review** | Reviewer | Vérifie SOLID, archi, multi-tenant, sécurité | **APPROVED** (sinon → étape 2) |
| **5. E2E** | Tester | Exécute les scénarios de test end-to-end | **GREEN** (sinon correction) |
| **6. Livraison** | Orchestrator | Commit + Merge Request | CI GitLab verte |

---

## 4. Règles Automatiques (injectées à chaque session)

### 4.1 Clean Architecture (`rules/architecture.md`)

```
core/
├── domain/          # Entités, Value Objects — AUCUNE dépendance externe
└── application/     # Use Cases + Ports (interfaces)
infra/               # Adaptateurs : TypeORM, Mongoose, Redis, Auth
modules/             # Composition Root NestJS (câblage uniquement)
common/              # Filtres, guards, decorators transverses
```

**Règles impératives :**
1. `core/` ne peut importer NestJS, TypeORM, Mongoose, BullMQ, ni aucun framework
2. Les use cases dépendent de **ports** (interfaces) via des symboles (`@Inject(TENANT_REPOSITORY)`)
3. Les adaptateurs `infra/` implémentent les ports
4. Les modules NestJS = composition root uniquement
5. Les entités de persistance restent dans `infra/` avec conversion `toDomain()`

### 4.2 Sécurité (`rules/security.md`)

| Règle | Implémentation |
|-------|---------------|
| **Pas de secrets en dur** | Variables d'environnement uniquement, `.env` gitignoré |
| **JWT_SECRET robuste** | Min 16 caractères, validé au démarrage (`env.validation.ts`) |
| **Isolation multi-tenant** | Tous les repositories filtrent par `tenantId` |
| **Guard obligatoire** | `JwtAuthGuard + TenantGuard` sur toutes les routes protégées |
| **Validation stricte** | `ValidationPipe` (whitelist + transform) + DTOs class-validator |
| **Pas d'injection SQL** | APIs TypeORM paramétrées uniquement |

### 4.3 Standards de Code (`rules/coding-standards.md`)

| Domaine | Convention |
|---------|-----------|
| **Variables/fonctions** | `camelCase` |
| **Classes/types** | `PascalCase` |
| **Constantes** | `UPPER_SNAKE_CASE` |
| **Fichiers** | `kebab-case` |
| **TypeScript** | `strict: true`, pas de `any`, `import type` privilégié |
| **Tests unitaires** | `*.spec.ts` à côté du code (Jest + ts-jest) |
| **Tests e2e** | `apps/api/test/*.e2e-spec.ts` (supertest) |

---

## 5. Skills (compétences spécialisées)

| Skill | Description | Quand l'utiliser |
|-------|-------------|------------------|
| **`code-analyzer`** | Analyse le code existant du monorepo | AVANT toute modification de code |
| **`api-caller`** | Appelle et valide les endpoints API | POUR tester les routes, vérifier HTTP status, auth, multi-tenant |
| **`db-query`** | Requêtes PostgreSQL/MongoDB/Redis | POUR comprendre les données, vérifier l'isolation, déboguer |

Ces skills sont des **modules réutilisables** que les agents chargent dynamiquement selon le contexte. Ils encapsulent les commandes, connexions et patterns spécifiques à chaque domaine.

---

## 6. Mémoire Persistante entre Sessions

### Le problème

Un développeur (humain ou IA) qui redémarre perd le contexte de la session précédente. Les tâches en cours, les décisions prises, l'état du code — tout est oublié.

### La solution

| Fichier | Rôle | Mécanisme |
|---------|------|-----------|
| **`TASKS.md`** | Suit les tâches (terminées, en cours, à faire) | Mis à jour en temps réel |
| **`contexts/session-state.md`** | État technique (DB, commandes, pièges connus) | Document complet de reprise |
| **`harness.md`** | Critères de validation (lint, typecheck, test, build) | Checklist automatique |
| **`contexts/project-context.md`** | Vision du projet, domaines, contraintes métier | Injecté à chaque session |
| **`contexts/tech-stack.md`** | Stack technique complète | Injecté à chaque session |

### Comment ça fonctionne

```
Session 1 : "Ajoute le module facturation"
   → Orchestrator crée les tâches dans TASKS.md
   → Codegen implémente entité + use case + controller
   → Reviewer approuve
   → Tester exécute les tests → GREEN
   → TASKS.md mis à jour : ✅ Entité, ✅ Use Case, 🔧 Controller en cours

   ... PC redémarre ...

Session 2 : "Lis TASKS.md et continue"
   → Orchestrator relit TASKS.md
   → Découvre : 🔧 Controller en cours
   → Reprend exactement là où on en était
   → Zéro perte de contexte
```

---

## 7. Scénarios de Test Documentés (9 scénarios)

Chaque feature critique a un **scénario de test écrit en markdown** avec des commandes reproductibles :

| Scénario | Couverture | Priorité |
|----------|-----------|----------|
| `tenant-create` | CRUD tenant, slug unique, 401/409 | Critique |
| `tenant-isolation` | Isolation inter-tenants | Critique |
| `oauth2-flow` | Flux complet OAuth2 Authorization Code | Critique |
| `oauth2-not-configured-503` | Régression : erreur 503 si OAuth mal configuré | Haute |
| `audit-queue` | File BullMQ audit + tenant isolation | Haute |
| `config-cors` | Validation CORS | Moyenne |
| `projects-crud` | CRUD complet avec isolation | Haute |
| `projects-web` | Frontend /projects (form, delete, isolation) | Haute |

### Exemple de scénario (`tenant-isolation.md`)

```bash
# Étape 1 : JWT du tenant-a avec x-tenant-id du tenant-b
curl -H "Authorization: Bearer $JWT_TENANT_A" \
     -H "x-tenant-id: $TENANT_B_ID" \
     http://localhost:3001/api/v1/tenants/$TENANT_B_ID
# Attendu : 401 Unauthorized

# Étape 2 : Sans x-tenant-id
curl -H "Authorization: Bearer $JWT_TENANT_A" \
     http://localhost:3001/api/v1/tenants/$TENANT_A_ID
# Attendu : 401 Missing x-tenant-id header
```

---

## 8. Intégrations Externes

### MCP (Model Context Protocol)

| Serveur | Type | Usage |
|---------|------|-------|
| **GitHub Copilot** | Remote | Créer/gérer PRs, issues, commentaires depuis la session |

### Commandes Personnalisées

| Commande | Description |
|----------|-------------|
| `mongo-review` | Review le modeling MongoDB (embed vs reference, index, aggrégations) |
| `test-loop` | Boucle les tests jusqu'à GREEN, corrige les échecs un par un |

---

## 9. Métriques du Système

| Catégorie | Métrique | Valeur |
|-----------|---------|--------|
| **Agents** | Agents configurés | 4 |
| **Skills** | Compétences disponibles | 3 |
| **Règles** | Fichiers auto-injectés | 3 |
| **Workflows** | Pipelines documentés | 2 |
| **Tests** | Scénarios documentés | 13 |
| **Code** | Use cases implémentés | 26 |
| **Code** | Ports (interfaces) | 21 |
| **Code** | Files BullMQ | 6 |
| **Code** | Domain entities | 7 (+ événements domaine) |
| **Code** | Tests unitaires (API) | 251 (55 suites) |
| **Code** | Tests e2e (API) | 90 (10 suites) |
| **Code** | Tests web (Vitest) | 75 (13 suites) |
| **Config** | Fichiers OpenCode | 28 |
| **Frontend** | Pages Next.js | 6 |
| **API** | Controllers | 10 |

---

## 10. Valeur Ajoutée — Ce que ça démontre

### 1. Vision Architecture
Clean Architecture + SOLID appliqués de A à Z, documentés et **contraints par des règles automatisées**. Pas de déviation possible.

### 2. Sécurité by Design
Règles de sécurité injectées à chaque session, reviewer dédié qui vérifie l'isolation multi-tenant, jamais de secrets en dur. **L'isolation inter-tenants est une exigence non négociable codée en dur.**

### 3. Qualité Logicielle
Chaîne obligatoire : code → lint → typecheck → test → review → e2e → merge. **Aucun code ne passe sans validation.** Le reviewer est en lecture seule — il ne peut pas "corriger" silencieusement.

### 4. DevOps Maturité
CI/CD GitLab, Terraform (AWS EKS), Helm, Docker Compose local, monitoring. Infrastructure as Code complète.

### 5. Productivité
Mémoire persistante entre sessions, skills réutilisables, workflows documentés. Un nouveau développeur (humain ou IA) peut reprendre en 2 minutes.

### 6. Standardisation
Les mêmes règles s'appliquent à tout le monde. Pas de débat sur les conventions : elles sont codées et injectées automatiquement.

### 7. Multi-tenant Security
Isolation des données garantie par des guards, des règles et un reviewer automatisé. **C'est une exigence de sécurité non négociable.**

---

## 11. Schéma Récapitulatif

```
┌─────────────────────────────────────────────────────────────────┐
│                    ORCHESTRATION OPENCODE                        │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐           │
│  │ORCHES-  │  │CODEGEN  │  │REVIEWER │  │TESTER   │           │
│  │TRATOR   │  │         │  │         │  │         │           │
│  │(primary)│  │(sub)    │  │(sub)    │  │(sub)    │           │
│  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘           │
│       │            │            │            │                  │
│  ┌────▼────────────▼────────────▼────────────▼────┐            │
│  │              SKILLS (3)                         │            │
│  │  code-analyzer │ api-caller │ db-query          │            │
│  └────────────────────────────────────────────────┘            │
│                                                                 │
│  ┌────────────────────────────────────────────────┐            │
│  │           RÈGLES AUTO-INJECTÉES (3)            │            │
│  │  architecture │ coding-standards │ security     │            │
│  └────────────────────────────────────────────────┘            │
│                                                                 │
│  ┌────────────────────────────────────────────────┐            │
│  │           MÉMOIRE PERSISTANTE                   │            │
│  │  TASKS.md │ session-state │ harness │ contexts  │            │
│  └────────────────────────────────────────────────┘            │
│                                                                 │
│  ┌────────────────────────────────────────────────┐            │
│  │           SCÉNARIOS DE TEST (9)                │            │
│  │  tenant-create │ tenant-isolation │ oauth2      │            │
│  │  audit-queue   │ projects-crud    │ web ...     │            │
│  └────────────────────────────────────────────────┘            │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                    PIPELINE (6 étapes)                          │
│  Plan → Générer → Vérifier → Review → E2E → Livrer            │
└─────────────────────────────────────────────────────────────────┘
```

---

*Dernière mise à jour : 2026-08-17*
