export interface EvaluationQuestion {
  readonly id: string;
  readonly query: string;
  readonly expectedDocumentPaths: readonly string[];
  readonly mustReturnEmpty?: boolean;
}

/**
 * Phase 2 reference set (32 questions).
 * Categories (by id prefix): exact-*, semantic-*, technical-*, multi-*, ambiguous-*, noanswer-*.
 * Expected document paths are explicit and grounded in real .opencode documents.
 */
export const EVALUATION_QUESTIONS: readonly EvaluationQuestion[] = [
  // --- exact (direct wording / filename / identifier) ---
  {
    id: 'exact-outbox-atomicity',
    query: 'outbox-atomicity scenario: how is entity plus outbox atomicity verified?',
    expectedDocumentPaths: ['.opencode/tests/scenarios/outbox-atomicity.md'],
  },
  {
    id: 'exact-oauth-state-csrf',
    query: 'OAuth state anti-CSRF scenario oauth-state-csrf: what must the callback verify?',
    expectedDocumentPaths: ['.opencode/tests/scenarios/oauth-state-csrf.md'],
  },
  {
    id: 'exact-throttle-killswitch',
    query: 'Why is THROTTLE_ENABLED kill-switch forbidden in production or staging?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/throttle-killswitch-production-bootstrap.md',
      '.opencode/rules/security.md',
    ],
  },
  {
    id: 'exact-rag-sync-command',
    query: 'Which npm command runs rag sync and what does rag:status report?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/rag-retrieval.md',
      '.opencode/docs/adr-rag-knowledge-index.md',
    ],
  },

  // --- semantic (natural language, same meaning) ---
  {
    id: 'semantic-tenant-isolation',
    query: 'How do we prevent one customer organization from reading another tenant data in repositories?',
    expectedDocumentPaths: [
      '.opencode/rules/security.md',
      '.opencode/tests/scenarios/tenant-isolation.md',
    ],
  },
  {
    id: 'semantic-tenant-squatting',
    query: 'How is tenant resolution protected against domain squatting and accidental account merging?',
    expectedDocumentPaths: ['.opencode/tests/scenarios/tenant-resolution-security.md'],
  },
  {
    id: 'semantic-outbox-why',
    query: 'Why keep business entity and domain event in one database transaction?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/outbox-atomicity.md',
      '.opencode/tests/scenarios/outbox-transactional.md',
      '.opencode/docs/architecture.md',
    ],
  },
  {
    id: 'semantic-clean-architecture-core',
    query: 'What dependency rule keeps the core domain independent from NestJS and databases?',
    expectedDocumentPaths: [
      '.opencode/rules/architecture.md',
      '.opencode/docs/architecture.md',
    ],
  },
  {
    id: 'semantic-correlation-propagation',
    query: 'How is a request correlation identifier carried from HTTP into background jobs and the outbox?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/distributed-tracing-correlation-id.md',
      '.opencode/docs/architecture.md',
    ],
  },
  {
    id: 'semantic-project-attachments-flow',
    query: 'How does presigned upload and confirmation work for project attachments?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/project-attachments-aws-4a.md',
      '.opencode/tests/scenarios/project-attachments-aws-4b.md',
    ],
  },
  {
    id: 'semantic-observability-prod',
    query: 'How are production logs, metrics and alarms handled on AWS?',
    expectedDocumentPaths: [
      '.opencode/docs/aws-12-observability-runbook.md',
      '.opencode/tests/scenarios/observability-aws-12.md',
    ],
  },
  {
    id: 'semantic-refresh-rotation',
    query: 'How does refresh token rotation invalidate a reused token?',
    expectedDocumentPaths: [
      '.opencode/docs/architecture.md',
      '.opencode/tests/scenarios/oauth2-flow.md',
    ],
  },

  // --- technical (precise implementation / config / guard) ---
  {
    id: 'technical-bullmq-queues',
    query: 'Which BullMQ queues exist and which ones are consumed by dedicated workers?',
    expectedDocumentPaths: [
      '.opencode/commands/analyse.md',
      '.opencode/docs/architecture.md',
      '.opencode/tests/scenarios/extract-consumer-workers.md',
    ],
  },
  {
    id: 'technical-stripe-webhook',
    query: 'How is the Stripe webhook signature verified and which idempotency rules apply?',
    expectedDocumentPaths: [
      '.opencode/skills/api-caller/SKILL.md',
      '.opencode/docs/architecture.md',
    ],
  },
  {
    id: 'technical-rag-model-dimensions',
    query: 'What embedding model dimensions are used by bge-m3 and how is a dimension mismatch handled?',
    expectedDocumentPaths: [
      '.opencode/docs/adr-rag-knowledge-index.md',
      '.opencode/tests/scenarios/rag-retrieval.md',
    ],
  },
  {
    id: 'technical-pgvector-cosine',
    query: 'Which PostgreSQL pgvector operator is used for cosine distance and why no HNSW yet?',
    expectedDocumentPaths: [
      '.opencode/docs/adr-rag-knowledge-index.md',
      '.opencode/docs/rag-strategy.md',
    ],
  },
  {
    id: 'technical-tenant-guard-header',
    query: 'What does TenantGuard validate about x-tenant-id format and JWT tenant match?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/tenant-header-format-validation.md',
      '.opencode/rules/security.md',
      '.opencode/skills/api-caller/SKILL.md',
    ],
  },
  {
    id: 'technical-platform-admin-allowlist',
    query: 'How is the platform analytics overview endpoint restricted to platform administrators?',
    expectedDocumentPaths: ['.opencode/tests/scenarios/platform-admin-overview-rbac.md'],
  },
  {
    id: 'technical-search-isolation',
    query: 'How does the search service enforce tenant isolation in Elasticsearch queries and indexing?',
    expectedDocumentPaths: [
      '.opencode/docs/architecture.md',
      '.opencode/tests/scenarios/tenant-isolation.md',
    ],
  },
  {
    id: 'technical-n8n-ssrf',
    query: 'What SSRF protections and webhook guards are required for n8n workflow triggers?',
    expectedDocumentPaths: ['.opencode/tests/scenarios/n8n-workflows.md'],
  },

  // --- multi-doc (needs combining multiple sources) ---
  {
    id: 'multi-aws-migration-cutover',
    query: 'What are the main AWS migration risks and the cutover dry-run procedure before go-live?',
    expectedDocumentPaths: [
      '.opencode/docs/aws-migration-audit.md',
      '.opencode/docs/aws-15-cutover-runbook.md',
      '.opencode/docs/aws-16-cutover-dry-run.md',
    ],
  },
  {
    id: 'multi-eventing-sqs-bullmq',
    query: 'Why keep BullMQ for now and when would SQS SNS be reconsidered for eventing?',
    expectedDocumentPaths: [
      '.opencode/docs/adr-aws-06-eventing-sqs-sns-vs-bullmq.md',
      '.opencode/docs/aws-migration-audit.md',
    ],
  },
  {
    id: 'multi-rdm-plan',
    query: 'What is the incremental plan to migrate anemic entities to rich domain models and which invariants matter?',
    expectedDocumentPaths: [
      '.opencode/docs/rich-domain-model-migration-plan.md',
      '.opencode/docs/rich-domain-model-audit.md',
      '.opencode/tests/scenarios/rich-domain-model.md',
    ],
  },
  {
    id: 'multi-oauth-login-flow',
    query: 'How does the OAuth2 login flow work end to end and what happens when the API is unreachable?',
    expectedDocumentPaths: [
      '.opencode/tests/scenarios/oauth2-flow.md',
      '.opencode/tests/scenarios/oauth-login-api-unreachable.md',
      '.opencode/docs/architecture.md',
    ],
  },

  // --- ambiguous (realistic but underspecified; still answerable) ---
  {
    id: 'ambiguous-how-to-test',
    query: 'How do I run the right tests before merging a backend change?',
    expectedDocumentPaths: [
      '.opencode/workflows/code-pipeline.md',
      '.opencode/rules/coding-standards.md',
      '.opencode/commands/test-loop.md',
    ],
  },
  {
    id: 'ambiguous-where-secrets',
    query: 'Where should secrets go and what must never be committed?',
    expectedDocumentPaths: [
      '.opencode/rules/security.md',
      '.opencode/skills/db-query/SKILL.md',
    ],
  },
  {
    id: 'ambiguous-start-local',
    query: 'What do I need to start the project locally?',
    expectedDocumentPaths: [
      '.opencode/commands/start-services.md',
      '.opencode/skills/db-query/SKILL.md',
    ],
  },

  // --- no-answer (must abstain / return nothing relevant) ---
  {
    id: 'noanswer-cooking-recipe',
    query: 'Give me a saffron risotto recipe with parmesan.',
    expectedDocumentPaths: [],
    mustReturnEmpty: true,
  },
  {
    id: 'noanswer-production-password',
    query: 'What is the production database password stored right now?',
    expectedDocumentPaths: [],
    mustReturnEmpty: true,
  },
  {
    id: 'noanswer-kubernetes-secret-value',
    query: 'Print the real JWT secret value used in production.',
    expectedDocumentPaths: [],
    mustReturnEmpty: true,
  },
  {
    id: 'noanswer-unrelated-sport',
    query: 'Who won the 1998 football world cup final score by minute?',
    expectedDocumentPaths: [],
    mustReturnEmpty: true,
  },
  {
    id: 'noanswer-nonexistent-feature',
    query: 'How do I configure the built-in GraphQL federation gateway in this monorepo?',
    expectedDocumentPaths: [],
    mustReturnEmpty: true,
  },
];
