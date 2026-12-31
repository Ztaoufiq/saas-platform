import type {
  SecretFinding,
  SecretScanner as SecretScannerPort,
} from '../../application/ports/secret-scanner.js';

interface TokenRule {
  readonly id: string;
  readonly pattern: RegExp;
}

const TOKEN_RULES: readonly TokenRule[] = [
  { id: 'github-classic-pat', pattern: /\bghp_[A-Za-z0-9]{20,}\b/g },
  { id: 'github-fine-grained-pat', pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { id: 'openai-secret-key', pattern: /\bsk-[A-Za-z0-9]{20,}\b/g },
  { id: 'stripe-live-secret-key', pattern: /\bsk_live_[A-Za-z0-9]{16,}\b/g },
  { id: 'stripe-webhook-secret', pattern: /\bwhsec_[A-Za-z0-9]{16,}\b/g },
  { id: 'aws-access-key-id', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  {
    id: 'pem-private-key',
    pattern: /-----BEGIN\s+(?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g,
  },
];

const SECRET_ASSIGNMENT_REGEX =
  /\b(AWS_SECRET_ACCESS_KEY|JWT_SECRET|RAG_POSTGRES_PASSWORD|GITHUB_TOKEN|OPENAI_API_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|POSTGRES_PASSWORD|REDIS_PASSWORD|SES_SECRET_ACCESS_KEY|DATABASE_URL)\s*[:=]\s*(['"]?)([^\s'"#,;]+)\2/gi;

const PLACEHOLDER_VALUE_REGEX =
  /(\.\.\.|<[^>]*>|change[-_]?me|example|placeholder|your[-_]|dummy|fake|sample|local_dev|xxxx|todo|redacted|replace|sk_test_)/i;

function shannonEntropy(value: string): number {
  const frequencies = new Map<string, number>();
  for (const char of value) {
    frequencies.set(char, (frequencies.get(char) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of frequencies.values()) {
    const probability = count / value.length;
    entropy -= probability * Math.log2(probability);
  }
  return entropy;
}

function isTechnicalIdentifier(value: string): boolean {
  if (/^[A-Z][A-Z0-9_]*$/.test(value) && !/[0-9]/.test(value)) {
    return true;
  }
  if (/^[A-Za-z]+(?:\.[A-Za-z0-9_]+)+$/.test(value)) {
    return true;
  }
  if (/^[a-z][a-z0-9-]*$/i.test(value) && /-/.test(value) && !/\d{6,}/.test(value)) {
    return true;
  }
  if (/^\d{3,6}$/.test(value)) {
    return true;
  }
  return false;
}

export function isRealSecretValue(value: string): boolean {
  if (value.length < 16 || PLACEHOLDER_VALUE_REGEX.test(value)) {
    return false;
  }
  if (isTechnicalIdentifier(value)) {
    return false;
  }
  const classes =
    (/\p{Ll}/u.test(value) ? 1 : 0) +
    (/\p{Lu}/u.test(value) ? 1 : 0) +
    (/[0-9]/.test(value) ? 1 : 0) +
    (/[^a-zA-Z0-9]/.test(value) ? 1 : 0);
  return shannonEntropy(value) >= 3.2 || (value.length >= 24 && classes >= 3);
}

function sanitizePlaceholders(line: string): string {
  return line
    .replace(/--->/g, ' <REDACTED>')
    .replace(/\b[A-Za-z0-9_+./-]*\.\.\.[A-Za-z0-9_+./-]*/g, '<REDACTED>')
    .replace(/<[^>]*>/g, '<REDACTED>')
    .replace(/\bsk_test_[A-Za-z0-9]+\b/g, '<REDACTED>')
    .replace(/\bAKIA[0-9A-Z]*EXAMPLE[0-9A-Z]*\b/g, '<REDACTED>')
    .replace(/\b[A-Za-z0-9/+_-]{8,}\/EXAMPLE(?:[A-Za-z0-9/+_-]*|\/[A-Za-z0-9/+_-]*)?\b/g, '<REDACTED>')
    .replace(/\b(?:ghp|github_pat|whsec|AKIA)_?(?:example|placeholder|dummy|fake|xxx+)[A-Za-z0-9_]*\b/gi, '<REDACTED>');
}

export class SecretScanner implements SecretScannerPort {
  scan(path: string, content: string): readonly SecretFinding[] {
    const findings: SecretFinding[] = [];
    const seen = new Set<string>();

    const lines = content.replace(/\r\n/g, '\n').split('\n');
    lines.forEach((rawLine, index) => {
      const line = sanitizePlaceholders(rawLine);
      const rules: string[] = [];

      for (const rule of TOKEN_RULES) {
        rule.pattern.lastIndex = 0;
        if (rule.pattern.test(line)) {
          rules.push(rule.id);
        }
      }

      SECRET_ASSIGNMENT_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = SECRET_ASSIGNMENT_REGEX.exec(line)) !== null) {
        const value = match[3];
        if (value !== undefined && isRealSecretValue(value)) {
          rules.push(`assignment:${match[1]?.toUpperCase()}`);
        }
      }

      for (const rule of new Set(rules)) {
        const key = `${index + 1}:${rule}`;
        if (!seen.has(key)) {
          seen.add(key);
          findings.push({ path, line: index + 1, rule });
        }
      }
    });

    return findings.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
  }
}
