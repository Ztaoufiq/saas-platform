import { registerDecorator } from 'class-validator';
import type { ValidationOptions } from 'class-validator';

// Express "trust proxy" only accepts a boolean, a trusted-hop count (number)
// or an IP/subnet expression compiled by proxy-addr. Passing raw strings such
// as "true" crashes at bootstrap ("invalid IP address: true"), so the accepted
// env syntax and the runtime value are handled in this single place:
//   - hop count between 1 and MAX_TRUSTED_HOPS ("10" -> 10)
//   - boolean literals ("true"/"false" -> true/false)
//   - proxy-addr presets: loopback | linklocal | uniquelocal (passed as-is)
//   - comma-separated list of IPv4/IPv6 addresses or CIDR blocks

export const TRUST_PROXY_PRESETS = ['loopback', 'linklocal', 'uniquelocal'] as const;

export const MAX_TRUSTED_HOPS = 10;

export type TrustProxySetting = boolean | number | string;

const IPV4_ENTRY =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}(\/(3[0-2]|[12]?\d))?$/;

function isValidIpv6Entry(entry: string): boolean {
  if (!entry.includes(':')) {
    return false;
  }
  const separatorIndex = entry.indexOf('/');
  const address =
    separatorIndex === -1 ? entry : entry.slice(0, separatorIndex);
  if (!/^[0-9A-Fa-f.:]+$/.test(address)) {
    return false;
  }
  if (separatorIndex !== -1) {
    const prefix = Number(entry.slice(separatorIndex + 1));
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) {
      return false;
    }
  }
  return true;
}

function isValidIpEntry(entry: string): boolean {
  if (entry.length === 0) {
    return false;
  }
  return IPV4_ENTRY.test(entry) || isValidIpv6Entry(entry);
}

export function isValidTrustProxy(raw: unknown): boolean {
  if (typeof raw !== 'string') {
    return false;
  }
  const value = raw.trim();

  // Tolerated and treated as unset downstream.
  if (value.length === 0) {
    return true;
  }

  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    return hops >= 1 && hops <= MAX_TRUSTED_HOPS;
  }

  if (value === 'true' || value === 'false') {
    return true;
  }

  if ((TRUST_PROXY_PRESETS as readonly string[]).includes(value)) {
    return true;
  }

  return value.split(',').every((entry) => isValidIpEntry(entry.trim()));
}

export function parseTrustProxy(raw: string): TrustProxySetting {
  const value = raw.trim();
  if (/^\d+$/.test(value)) {
    return Number(value);
  }
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return value;
}

// Register the @IsValidTrustProxy decorator used by the env validation.
export function IsValidTrustProxy(validationOptions?: ValidationOptions) {
  return function (target: object, propertyName: string): void {
    registerDecorator({
      name: 'isValidTrustProxy',
      target: target.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown): boolean {
          return isValidTrustProxy(value);
        },
        defaultMessage(): string {
          return `${propertyName} must be a hop count between 1 and ${MAX_TRUSTED_HOPS}, "true"/"false", one of ${TRUST_PROXY_PRESETS.join('|')} or a comma-separated list of IP addresses or CIDR blocks`;
        },
      },
    });
  };
}