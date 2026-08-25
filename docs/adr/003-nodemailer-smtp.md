# ADR-003 : nodemailer comme client SMTP

## Statut

Accepté

## Contexte

Le système email avait un stub `LoggerEmailSender` qui loguait au lieu
d'envoyer. Il fallait choisir un client SMTP pour l'envoi réel.

## Décision

Nous utilisons **nodemailer** comme client SMTP :

```typescript
import * as nodemailer from 'nodemailer';
const transporter = nodemailer.createTransport({ host, port, auth: { user, pass } });
await transporter.sendMail({ from, to, subject, text });
```

Le binding est configurable via la variable `SMTP_HOST` :
- Si `SMTP_HOST` est défini → `SmtpEmailSender` (nodemailer)
- Sinon → `LoggerEmailSender` (fallback stub)

## Conséquences

### Positives
- Bibliothèque mature (10+ ans), très documentée
- Supporte tous les providers SMTP (AWS SES, Resend, Gmail, etc.)
- Fallback automatique vers le stub en dev local (pas de config SMTP requise)
- Facile à remplacer (le port `EmailSender` est abstraction)

### Négatives
- Dépendance supplémentaire (~2 Mo)
- Pas de support natif des templates HTML (texte brut pour l'instant)

## Alternatives considérées

1. **@nestjs-modules/mailer** : rejeté — surcouche NestJS inutile, le port `EmailSender` suffit
2. **Resend SDK** : rejeté — dépendance à un provider spécifique, nodemailer est plus flexible
3. **AWS SES SDK** : rejeté — même raison, nodemailer supporte SES via SMTP
4. **Envoi direct (sans client)** : rejeté — trop complexe à maintenir
