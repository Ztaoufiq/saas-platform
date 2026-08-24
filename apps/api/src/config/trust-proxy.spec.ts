import { isValidTrustProxy, parseTrustProxy } from './trust-proxy';

describe('parseTrustProxy', () => {
  it('converts hop counts to numbers (Express rejects raw strings)', () => {
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy('10')).toBe(10);
    expect(parseTrustProxy(' 2 ')).toBe(2);
  });

  it('converts boolean literals to real booleans', () => {
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('false')).toBe(false);
  });

  it('passes presets and IP/CIDR lists through unchanged', () => {
    expect(parseTrustProxy('loopback')).toBe('loopback');
    expect(parseTrustProxy('linklocal')).toBe('linklocal');
    expect(parseTrustProxy('uniquelocal')).toBe('uniquelocal');
    expect(parseTrustProxy('10.0.0.0/8')).toBe('10.0.0.0/8');
    expect(parseTrustProxy('10.0.0.0/8,172.16.0.0/12')).toBe(
      '10.0.0.0/8,172.16.0.0/12',
    );
    expect(parseTrustProxy('::1')).toBe('::1');
  });
});

describe('isValidTrustProxy', () => {
  it('accepts every supported shape', () => {
    const validValues = [
      '1',
      '10',
      'true',
      'false',
      'loopback',
      'linklocal',
      'uniquelocal',
      '10.0.0.1',
      '10.0.0.0/8',
      '::1',
      '::ffff:10.0.0.1',
      '2001:db8::/32',
      '10.0.0.1,192.168.0.0/16',
      '10.0.0.0/8, 172.16.0.0/12',
      '',
    ];

    for (const value of validValues) {
      expect(isValidTrustProxy(value)).toBe(true);
    }
  });

  it('rejects unbounded or malformed values', () => {
    const invalidValues = [
      '0',
      '11',
      '-1',
      'TRUE',
      'yes',
      'proxy.internal',
      '10.0.0.256',
      '10.0.0.0/33',
      '10.0.0.0/8,',
      ',10.0.0.0/8',
      '10.0.0.0/8,,172.16.0.0/12',
      'not an ip at all',
    ];

    for (const value of invalidValues) {
      expect(isValidTrustProxy(value)).toBe(false);
    }
  });

  it('rejects non-string inputs', () => {
    expect(isValidTrustProxy(undefined)).toBe(false);
    expect(isValidTrustProxy(1)).toBe(false);
    expect(isValidTrustProxy(true)).toBe(false);
  });
});
