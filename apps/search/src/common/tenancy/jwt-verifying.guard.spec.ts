import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { sign } from 'jsonwebtoken';
import { JwtVerifyingGuard } from './jwt-verifying.guard';
import type { AuthenticatedRequest } from './current-user.decorator';

describe('JwtVerifyingGuard', () => {
  const SECRET = 'a-very-long-secret-that-passes-the-min-length-rule';

  function createRequest(
    authorization?: string,
  ): AuthenticatedRequest {
    return {
      headers: authorization ? { authorization } : {},
    } as AuthenticatedRequest;
  }

  function createContext(request: AuthenticatedRequest) {
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as Parameters<JwtVerifyingGuard['canActivate']>[0];
  }

  function guard(secret: string): JwtVerifyingGuard {
    return new JwtVerifyingGuard(
      new ConfigService({ JWT_SECRET: secret }),
    );
  }

  it('verifies an HS256 token and attaches the authenticated user', () => {
    const token = sign(
      { sub: 'user-1', tenantId: 'tenant-a', email: 'a@b.test', role: 'member' },
      SECRET,
      { algorithm: 'HS256' },
    );
    const request = createRequest(`Bearer ${token}`);
    const g = guard(SECRET);

    expect(g.canActivate(createContext(request))).toBe(true);
    expect(request.user).toMatchObject({
      id: 'user-1',
      tenantId: 'tenant-a',
      role: 'member',
    });
  });

  it('rejects a missing or malformed Authorization header', () => {
    const g = guard(SECRET);
    expect(() => g.canActivate(createContext(createRequest()))).toThrow(
      UnauthorizedException,
    );
    expect(() => g.canActivate(createContext(createRequest('Basic abc')))).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      g.canActivate(createContext(createRequest('Bearer '))),
    ).toThrow(UnauthorizedException);
  });

  it('rejects an expired token', () => {
    const token = sign(
      { sub: 'user-1', tenantId: 'tenant-a', email: 'a@b.test', role: 'member' },
      SECRET,
      { algorithm: 'HS256', expiresIn: -10 },
    );
    expect(() => {
      guard(SECRET).canActivate(
        createContext(createRequest(`Bearer ${token}`)),
      );
    }).toThrow('JWT invalide ou expiré');
  });

  it('rejects a tampered token', () => {
    const token = sign(
      { sub: 'user-1', tenantId: 'tenant-a', email: 'a@b.test', role: 'member' },
      SECRET,
      { algorithm: 'HS256' },
    );
    const tampered = `${token.slice(0, -4)}xxxx`;
    expect(() => {
      guard(SECRET).canActivate(createContext(createRequest(`Bearer ${tampered}`)));
    }).toThrow('JWT invalide ou expiré');
  });

  it('rejects a token missing sub or tenantId (claims narrowing)', () => {
    const token = sign({ email: 'a@b.test' }, SECRET, { algorithm: 'HS256' });
    expect(() => {
      guard(SECRET).canActivate(createContext(createRequest(`Bearer ${token}`)));
    }).toThrow('JWT invalide');
  });

  it('rejects a token signed with a different secret', () => {
    const token = sign(
      { sub: 'u1', tenantId: 'tenant-a' },
      'another-secret-that-is-long-enough-for-testing',
      { algorithm: 'HS256' },
    );
    expect(() => {
      guard(SECRET).canActivate(createContext(createRequest(`Bearer ${token}`)));
    }).toThrow('JWT invalide ou expiré');
  });

  it('rejects an unsigned (alg=none) token, signature is mandatory', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    const payload = Buffer.from(
      JSON.stringify({ sub: 'u1', tenantId: 'tenant-a' }),
    ).toString('base64url');
    const unsigned = `${header}.${payload}.`;

    expect(() => {
      guard(SECRET).canActivate(createContext(createRequest(`Bearer ${unsigned}`)));
    }).toThrow('JWT invalide ou expiré');
  });

  it('fails closed when JWT_SECRET is not configured', () => {
    const token = sign(
      { sub: 'u1', tenantId: 'tenant-a' },
      SECRET,
      { algorithm: 'HS256' },
    );
    expect(() => {
      guard('').canActivate(
        createContext(createRequest(`Bearer ${token}`)),
      );
    }).toThrow(UnauthorizedException);
  });
});