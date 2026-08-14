export interface AuthResult {
  accessToken: string;
  expiresIn: number;
  user: {
    id: string;
    tenantId: string;
    email: string;
    role: string;
  };
}
