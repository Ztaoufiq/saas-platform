# Configuration opencode

Ce fichier documente la configuration opencode du monorepo. La configuration
effective vit dans `/workspace/opencode.json`.

## Contenu

- **Modèle** : `anthropic/claude-sonnet-4-6` pour tous les agents.
- **Agent par défaut** : `orchestrator`.
- **Instructions injectées** : `AGENTS.md`, `context.md`, `rules/*`, `contexts/*`.
- **MCP** : serveur GitHub distant (voir `mcp/github.md`).
- **Plugins** : `start-dev-servers.ts` (auto-découvert dans `.opencode/plugins/`, hook `event` sur `session.created` → démarre l'infra Docker + build shared + migrations + API/Web à chaque nouvelle session).
- **Commandes** : `/tasks`, `/analyse`, `/test-loop`, `/mongo-review`, `/start-services` (démarrage manuel de la stack — voir `commands/`).
- **Permissions** : `edit` et `bash` en mode `ask`.

## Arborescence

```
.opencode/
├── config.md        # ce fichier
├── context.md       # contexte global injecté à chaque session
├── harness.md       # configuration de test / validation
├── agents/          # agents opencode (orchestrator, codegen, reviewer, tester)
├── skills/          # skills (un dossier par skill, SKILL.md obligatoire)
├── plugins/         # plugins (start-dev-servers.ts)
├── rules/           # règles injectées (architecture, standards, sécurité)
├── contexts/        # contextes projet et stack
├── mcp/             # documentation des serveurs MCP
├── workflows/       # processus (code-pipeline, event-driven)
├── tests/           # scénarios de test
└── docs/            # documentation d'architecture
```

## Règles opencode

1. Un agent = un fichier `.opencode/agents/<nom>.md` ; le corps devient le prompt.
2. Un skill = un dossier `.opencode/skills/<nom>/SKILL.md` (nom = nom du dossier).
3. Les fichiers `rules/` et `contexts/` sont injectés via `instructions` dans
   `opencode.json` pour être toujours disponibles.
4. Après toute modification de la config ou d'un agent/skill : **quitter et
   relancer opencode** (la config n'est pas rechargée à chaud).
