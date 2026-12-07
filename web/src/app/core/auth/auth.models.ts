export type Role = 'Requester' | 'Officer' | 'Admin';

export interface Tenant {
  id: number;
  slug: string;
  nameAr: string;
  nameEn: string;
}

export interface AuthUser {
  id: number;
  email: string;
  fullNameAr: string;
  fullNameEn: string;
  role: Role;
  tenant: Tenant;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
  /** Epoch millis when the access token was issued. */
  obtainedAt: number;
}

export interface LoginRequest {
  email: string;
  password: string;
}
