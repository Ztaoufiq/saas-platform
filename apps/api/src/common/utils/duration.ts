const SECONDS_PER_UNIT: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86_400,
};

/**
 * Parses a duration string ("30s", "15m", "12h", "7d") into milliseconds.
 * Throws on malformed input: callers derive security-relevant TTLs from it,
 * so failing fast beats silently issuing tokens with a wrong lifetime.
 */
export function parseDurationToMs(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid duration format: "${value}"`);
  }

  const amount = Number(match[1]);
  const unit = match[2];
  if (!Number.isFinite(amount) || !unit) {
    throw new Error(`Invalid duration format: "${value}"`);
  }

  return amount * (SECONDS_PER_UNIT[unit] ?? 0) * 1000;
}
