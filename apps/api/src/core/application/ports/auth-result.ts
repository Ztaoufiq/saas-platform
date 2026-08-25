export interface AuthResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  /** Refresh token lifetime in seconds (drives the BFF cookie maxAge). */
  refreshExpiresIn: number;
  user: {
    id: string;
    tenantId: string;
    email: string;
    role: string;
  };
}
