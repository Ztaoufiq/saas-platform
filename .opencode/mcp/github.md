# Serveur MCP GitHub

## Configuration

Le serveur MCP GitHub est configuré dans `opencode.json` comme serveur
**remote** (GitHub Copilot MCP) :

```jsonc
"mcp": {
  "github": {
    "type": "remote",
    "url": "https://api.githubcopilot.com/mcp/",
    "enabled": true,
    "headers": {
      "Authorization": "Bearer {env:GITHUB_TOKEN}"
    }
  }
}
```

## Prérequis

- Un **Personal Access Token** GitHub avec les scopes `repo`, `read:org`,
  `workflow`.
- Le token doit être disponible dans l'environnement d'opencode sous la
  variable `GITHUB_TOKEN` (jamais commité).

```bash
export GITHUB_TOKEN="ghp_..."   # hôte
# ou docker-compose environment
```

## Capacités offertes

- Créer et gérer des issues et pull requests.
- Lire le contenu des dépôts et le statut des checks.
- Commenter les reviews et les revues de code.

## Rappels

- La substitution `{env:GITHUB_TOKEN}` est native dans opencode
  (pas de `${VAR}`).
- Après une modification de `opencode.json`, quitter et relancer opencode.
