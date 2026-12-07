import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { AuthUser, LoginRequest, Session } from './auth.models';

interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
}

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly api = inject(ApiClient);

  login(request: LoginRequest): Observable<Session> {
    return this.api.post<AuthResponse>('/api/auth/login', request).pipe(map(toSession));
  }

  refresh(refreshToken: string): Observable<Session> {
    return this.api.post<AuthResponse>('/api/auth/refresh', { refreshToken }).pipe(map(toSession));
  }

  logout(refreshToken: string): Observable<void> {
    return this.api.post<void>('/api/auth/logout', { refreshToken });
  }

  me(): Observable<AuthUser> {
    return this.api.get<AuthUser>('/api/auth/me');
  }
}

function toSession(response: AuthResponse): Session {
  return { ...response, obtainedAt: Date.now() };
}
