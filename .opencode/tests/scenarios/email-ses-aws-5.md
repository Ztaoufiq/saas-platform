# AWS-5 — Adaptateur SES + sélection du provider email

- **Tâche** : AWS-5 (dépend de AWS-1/AWS-2)
- **Cibles** :
  - `apps/api/src/infra/email/ses-email.sender.ts`
  - `apps/api/src/infra/email/email-sender.factory.ts`
  - `apps/api/src/config/configuration.ts` (`emailConfig`)
  - `apps/api/src/config/email-config.guard.ts`
  - `apps/api/src/main.ts`, `apps/api/src/worker.ts`
  - `apps/api/src/infra/queue/queue.module.ts`, `apps/api/src/infra/workers/worker.module.ts`
  - `infra/terraform/ses.tf` (+ variables/outputs)

## Comportement

### Sélection du provider

`EMAIL_PROVIDER` accepte `ses | smtp | logger` (normalisé trim + lowercase).

| `EMAIL_PROVIDER` | Provider effectif | Contrainte |
| --- | --- | --- |
| `ses` | `SesEmailSender` | `SES_FROM` non vide + client SES injecté |
| `smtp` | `SmtpEmailSender` | — |
| `logger` | `LoggerEmailSender` | — |
| absent (dev/test) | `smtp` si `SMTP_HOST`, sinon `logger` | compatibilité historique |

- Envoi SES v2 : `SendEmailCommand` avec `FromEmailAddress`, `Destination.ToAddresses`,
  `Content.Simple` (Subject + Body Text) et `ConfigurationSetName` si
  `SES_CONFIGURATION_SET` est défini.
- Les erreurs SES sont normalisées via `toAwsServiceError('ses', error)`
  (`AwsServiceError`, `service='ses'`, `retryable` calculé).
- Logs masqués via `maskEmail` (aucune PII brute, aucune clé AWS).

### Fail-fast production/staging

`assertEmailConfigSafeInStrictEnv(config)` est appelé dans `main.ts` **et**
`worker.ts` avant `init/listen`.

- `NODE_ENV ∈ {production, staging}` :
  - provider absent/vide → throw `EMAIL_PROVIDER est obligatoire...`
  - provider `smtp`/`logger` → throw `... interdit en production/staging`
  - `EMAIL_PROVIDER=ses` sans `SES_FROM` → throw `SES_FROM est obligatoire...`
- `development`/`test` : pas de throw pour la compatibilité (fallback conservé).
  Exception : si `EMAIL_PROVIDER=ses` est explicitement choisi sans `SES_FROM`,
  throw (évite une mauvaise config silencieuse).

### Configuration

- `email.provider` : provider normalisé (`undefined` si absent).
- `email.from` : `SES_FROM` → `SMTP_FROM` → `noreply@saas.local`.
- `email.ses.fromAddress` : `SES_FROM` (fallback legacy `AWS_SES_FROM_ADDRESS`).
- `email.ses.configurationSet` : `SES_CONFIGURATION_SET`
  (fallback legacy `AWS_SES_CONFIGURATION_SET`).
- `email.smtp.*` : inchangé.

### Terraform

- Identité SES v2 de domaine (Easy DKIM) ou d'adresse (fallback sans domaine).
- Configuration set (TLS REQUIRE, reputation metrics, suppression
  BOUNCE/COMPLAINT) + event destination CloudWatch pour `BOUNCE`/`COMPLAINT`.
- `aws_sesv2_account_suppression_attributes` (BOUNCE/COMPLAINT).
- IAM least-privilege `ses:SendEmail`/`ses:SendRawEmail` scopé aux ARN
  identités + configuration set (aucun `*`), exposé via `ses_send_policy_arn`.
- **Sortie du sandbox SES** : opération manuelle (console AWS), non automatisée.
  DKIM/SPF/DMARC sont des enregistrements DNS à publier (tokens en output) ;
  l'émulateur ne prouve pas la délivrabilité réelle.

## Scénarios de test

1. **Envoi SES nominal** : commande `SendEmailCommand` avec from/to/subject/text.
2. **Configuration set** : `ConfigurationSetName` présent seulement si configuré.
3. **Erreur SES** : `send` rejette → `AwsServiceError` (`service='ses'`, code,
   retryable).
4. **SES sans `SES_FROM`** : `AwsClientConfigurationError`, aucun appel réseau.
5. **Factory** : sélection `ses`/`smtp`/`logger`, `ses` sans client → throw,
   fallback dev basé sur `SMTP_HOST`.
6. **Guard strict** : prod/staging refusent provider manquant, `smtp`/`logger`,
   et `ses` sans `SES_FROM` ; config SES complète acceptée.
7. **Validation env** : `EMAIL_PROVIDER` normalisé, vide = absent, valeur
   inconnue rejetée.

## Vérification

```bash
npm test -w @saas/api -- --runInBand
npm run typecheck -w @saas/api
npm run lint -w @saas/api
npm run build -w @saas/api
```
