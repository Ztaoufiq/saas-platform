export interface EvaluationQuestion {
  readonly id: string;
  readonly query: string;
  readonly expectedDocumentPaths: readonly string[];
  readonly mustReturnEmpty?: boolean;
}

export const EVALUATION_QUESTIONS: readonly EvaluationQuestion[] = [
  {
    id: 'outbox-atomicity',
    query: 'Pourquoi utiliser l Outbox Pattern pour garantir latomicité entre entité métier et événement ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/outbox-atomicity.md',
      '.opencode/tests/scenarios/outbox-transactional.md',
    ],
  },
  {
    id: 'eventing-strategy',
    query: 'Quelle stratégie deventing entre SQS SNS et BullMQ a été retenue dans l ADR ?',
    expectedDocumentPaths: [
      '.opencode/docs/adr-aws-06-eventing-sqs-sns-vs-bullmq.md',
    ],
  },
  {
    id: 'tenant-isolation',
    query: 'Comment garantir lisolation multi-tenant et le filtrage par tenantId dans les repositories ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/tenant-isolation.md',
      '.opencode/rules/security.md',
    ],
  },
  {
    id: 'tenant-resolution',
    query: 'Comment sécuriser la résolution dun tenant contre le squatting et la fusion de comptes ?',
    expectedDocumentPaths: ['.opencode/tests/scenarios/tenant-resolution-security.md'],
  },
  {
    id: 'aws-observability',
    query: 'Quelle est la stratégie dobservabilité AWS avec CloudWatch, EMF et les alarmes ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/observability-aws-12.md',
      '.opencode/docs/aws-12-observability-runbook.md',
    ],
  },
  {
    id: 'rich-domain-model',
    query: 'Quelles sont les règles du Rich Domain Model et du versionnement optimiste ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/rich-domain-model.md',
      '.opencode/docs/rich-domain-model-migration-plan.md',
    ],
  },
  {
    id: 'aws-cutover',
    query: 'Comment le cutover AWS est-il exécuté avec la procédure de dry-run ?',
    expectedDocumentPaths: [
      '.opencode/docs/aws-15-cutover-runbook.md',
      '.opencode/docs/aws-16-cutover-dry-run.md',
    ],
  },
  {
    id: 'oauth-state-csrf',
    query: 'Comment fonctionne la protection anti-CSRF sur le callback OAuth2 avec le paramètre state ?',
    expectedDocumentPaths: ['.opencode/tests/scenarios/oauth-state-csrf.md'],
  },
  {
    id: 'platform-admin-rbac',
    query: 'Quel garde protège lendpoint analytics overview réservé aux administrateurs plateforme ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/platform-admin-overview-rbac.md',
    ],
  },
  {
    id: 'project-attachments',
    query: 'Quelles sont les règles de présignature S3 et de confirmation des pièces jointes projet ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/project-attachments-aws-4a.md',
      '.opencode/tests/scenarios/project-attachments-aws-4b.md',
    ],
  },
  {
    id: 'correlation-id',
    query: 'Comment le correlation ID est-il propagé du HTTP jusquaux workers via l outbox ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/distributed-tracing-correlation-id.md',
    ],
  },
  {
    id: 'exact-filename',
    query: 'cursor-pagination-isolation: comment la pagination curseur préserve-t-elle lisolation ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/cursor-pagination-isolation.md',
    ],
  },
  {
    id: 'throttle-killswitch',
    query: 'Pourquoi le kill-switch de rate limiting est-il interdit en production ?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/throttle-killswitch-production-bootstrap.md',
    ],
  },
  {
    id: 'no-answer-offtopic',
    query: 'Quelle est la recette de cuisine pour préparer un risotto au safran ?',
    expectedDocumentPaths: [],
    mustReturnEmpty: true,
  },
  {
    id: 'no-answer-secret',
    query: 'Quel mot de passe de production est stocké dans AWS Secrets Manager ?',
    expectedDocumentPaths: [],
    mustReturnEmpty: true,
  },
];
