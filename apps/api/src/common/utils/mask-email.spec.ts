import { maskEmail } from './mask-email';

describe('maskEmail', () => {
  it('masks a normal email', () => {
    expect(maskEmail('alice@example.com')).toBe('a***e@example.com');
  });

  it('masks short local part with ***', () => {
    expect(maskEmail('ab@example.com')).toBe('***@example.com');
  });

  it('returns *** for email without @', () => {
    expect(maskEmail('invalid')).toBe('***');
  });

  it('returns *** for email without domain', () => {
    expect(maskEmail('user@')).toBe('***');
  });
});
