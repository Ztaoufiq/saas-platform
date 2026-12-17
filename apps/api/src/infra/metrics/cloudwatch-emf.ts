export const DEFAULT_CLOUDWATCH_METRICS_NAMESPACE = 'saas-platform';

export type EmfUnit =
  | 'Count'
  | 'Seconds'
  | 'Milliseconds'
  | 'Percent'
  | 'None';

export interface BuildEmfLogInput {
  namespace: string;
  metricName: string;
  value: number;
  unit?: EmfUnit;
  dimensions?: Record<string, string>;
  timestamp?: number;
}

interface CloudWatchEmfDocument {
  _aws: {
    Timestamp: number;
    CloudWatchMetrics: Array<{
      Namespace: string;
      Dimensions: string[][];
      Metrics: Array<{ Name: string; Unit: EmfUnit }>;
    }>;
  };
  [key: string]: unknown;
}

function assertNonEmpty(value: string, field: string): string {
  const normalized = value.trim();
  if (normalized.length === 0) {
    throw new Error(`${field} must not be empty`);
  }
  return normalized;
}

function assertFiniteNumber(value: number, field: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`${field} must be a finite number`);
  }
  return value;
}

function normalizeDimensions(
  dimensions: Record<string, string> | undefined,
): Record<string, string> {
  if (dimensions === undefined) {
    return {};
  }

  const entries = Object.entries(dimensions).map(([key, value]) => {
    const normalizedKey = assertNonEmpty(key, 'dimension name');
    const normalizedValue = assertNonEmpty(String(value), `dimension ${normalizedKey}`);
    return [normalizedKey, normalizedValue] as const;
  });

  entries.sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(entries);
}

export function buildEmfLog(input: BuildEmfLogInput): CloudWatchEmfDocument {
  const namespace = assertNonEmpty(input.namespace, 'namespace');
  const metricName = assertNonEmpty(input.metricName, 'metricName');
  const value = assertFiniteNumber(input.value, 'value');
  const unit = input.unit ?? 'None';
  const dimensions = normalizeDimensions(input.dimensions);
  const timestamp = input.timestamp ?? Date.now();

  assertFiniteNumber(timestamp, 'timestamp');

  const dimensionKeys = Object.keys(dimensions);

  const document: CloudWatchEmfDocument = {
    _aws: {
      Timestamp: timestamp,
      CloudWatchMetrics: [
        {
          Namespace: namespace,
          Dimensions: [dimensionKeys],
          Metrics: [{ Name: metricName, Unit: unit }],
        },
      ],
    },
    [metricName]: value,
    ...dimensions,
  };

  return document;
}

export function serializeEmfLog(input: BuildEmfLogInput): string {
  return JSON.stringify(buildEmfLog(input));
}

export function isCloudWatchEmfEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const raw = env.CLOUDWATCH_EMF_ENABLED;
  if (typeof raw !== 'string') {
    return false;
  }
  return raw.trim().toLowerCase() === 'true';
}

export function resolveCloudWatchMetricsNamespace(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env.CLOUDWATCH_METRICS_NAMESPACE;
  if (typeof raw !== 'string') {
    return DEFAULT_CLOUDWATCH_METRICS_NAMESPACE;
  }
  const normalized = raw.trim();
  return normalized.length > 0 ? normalized : DEFAULT_CLOUDWATCH_METRICS_NAMESPACE;
}
