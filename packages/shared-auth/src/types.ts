export interface AccessTokenPayload {
  sub: string;
  tenantId: string;
  email: string;
  role: string;
}

export interface AuthenticatedUser {
  id: string;
  tenantId: string;
  email: string;
  role: string;
}
