import { plainToInstance } from 'class-transformer';
import { IsString, validate } from 'class-validator';
import {
  isValidTrustProxy,
  MAX_TRUSTED_HOPS,
  parseTrustProxy,
  TRUST_PROXY_PRESETS,
} from './trust-proxy';
import { IsValidTrustProxy } from './trust-proxy';

describe('trust-proxy', () => {
  describe('isValidTrustProxy', () => {
    it('accepts empty/absent values (unset downstream)', () => {
      expect(isValidTrustProxy('')).toBe(true);
      expect(isValidTrustProxy('   ')).toBe(true);
    });

    it('accepts a hop count within bounds', () => {
      expect(isValidTrustProxy('1')).toBe(true);
      expect(isValidTrustProxy(String(MAX_TRUSTED_HOPS))).toBe(true);
    });

    it('rejects a hop count out of bounds', () => {
      expect(isValidTrustProxy('0')).toBe(false);
      expect(isValidTrustProxy(String(MAX_TRUSTED_HOPS + 1))).toBe(false);
    });

    it('accepts the boolean literals and presets', () => {
      expect(isValidTrustProxy('true')).toBe(true);
      expect(isValidTrustProxy('false')).toBe(true);
      TRUST_PROXY_PRESETS.forEach((preset) =>
        expect(isValidTrustProxy(preset)).toBe(true),
      );
    });

    it('accepts comma-separated IPv4/CIDR lists', () => {
      expect(isValidTrustProxy('10.0.0.1,10.0.0.2/32')).toBe(true);
    });

    it('accepts IPv6 entries and CIDR blocks', () => {
      expect(isValidTrustProxy('2001:db8::1')).toBe(true);
      expect(isValidTrustProxy('2001:db8::/32')).toBe(true);
    });

    it('rejects malformed IPv6 entries', () => {
      expect(isValidTrustProxy('2001:db8::/129')).toBe(false);
      expect(isValidTrustProxy('2001:db8::/abc')).toBe(false);
      expect(isValidTrustProxy('2001:db8::zz')).toBe(false);
    });

    it.each(['10.0.0.1,', ',', '10.0.0.1, ', ' maybe '])(
      'rejects an empty entry inside a list (%j)',
      (raw) => {
        expect(isValidTrustProxy(raw)).toBe(false);
      },
    );

    it('rejects garbage and non-string input', () => {
      expect(isValidTrustProxy('maybe')).toBe(false);
      expect(isValidTrustProxy(42)).toBe(false);
      expect(isValidTrustProxy(undefined)).toBe(false);
    });
  });

  describe('parseTrustProxy', () => {
    it('parses a hop count, booleans and presets', () => {
      expect(parseTrustProxy('2')).toBe(2);
      expect(parseTrustProxy('true')).toBe(true);
      expect(parseTrustProxy('false')).toBe(false);
      expect(parseTrustProxy('loopback')).toBe('loopback');
      expect(parseTrustProxy('10.0.0.1')).toBe('10.0.0.1');
    });
  });

  describe('IsValidTrustProxy decorator', () => {
    class TrustProxySpecConfig {
      @IsString()
      @IsValidTrustProxy()
      TRUST_PROXY: string | undefined;
    }

    it('reports the custom message when the value is invalid', async () => {
      const errors = await validate(
        plainToInstance(TrustProxySpecConfig, { TRUST_PROXY: 'garbage' }),
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]?.constraints?.isValidTrustProxy).toContain(
        'must be a hop count between 1 and',
      );
    });

    it('accepts a valid trust proxy value', async () => {
      const errors = await validate(
        plainToInstance(TrustProxySpecConfig, { TRUST_PROXY: 'loopback' }),
      );
      expect(errors).toHaveLength(0);
    });
  });
});