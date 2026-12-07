import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { AuthApi } from './auth.api';
import { AuthUser, LoginRequest, Role, Session } from './auth.models';

const STORAGE_KEY = 'sanad.session.v1';

/**
 * Session state lives in signals rather than in NgRx: it is app-wide, interceptors and
 * guards must read it synchronously, and it is not server-cache data (see ADR-002).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly state = signal<Session | null>(readStoredSession());

  readonly session = this.state.asReadonly();
  readonly user = computed<AuthUser | null>(() => this.state()?.user ?? null);
  readonly isAuthenticated = computed(() => this.state() !== null);
  readonly role = computed<Role | null>(() => this.state()?.user.role ?? null);
  readonly isOfficer = computed(() => this.role() === 'Officer' || this.role() === 'Admin');

  accessToken(): string | null {
    return this.state()?.accessToken ?? null;
  }

  refreshToken(): string | null {
    return this.state()?.refreshToken ?? null;
  }

  login(request: LoginRequest): Observable<Session> {
    return this.api.login(request).pipe(tap((session) => this.setSession(session)));
  }

  setSession(session: Session): void {
    this.state.set(session);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Storage disabled (private mode): the session still works for this tab.
    }
  }

  /** Clears local state immediately; the server-side refresh token is revoked in the background. */
  clear(): void {
    const token = this.refreshToken();
    this.state.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    if (token) this.api.logout(token).subscribe({ error: () => undefined });
  }

  /** Replaces the cached user after a profile change, keeping the same tokens. */
  updateUser(user: AuthUser): void {
    const current = this.state();
    if (!current) return;
    this.setSession({ ...current, user });
  }

  hasRole(...roles: Role[]): boolean {
    const current = this.role();
    return !!current && roles.includes(current);
  }
}

function readStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed?.accessToken || !parsed?.refreshToken || !parsed?.user) return null;
    return parsed;
  } catch {
    return null;
  }
}
