import { Injectable, inject } from '@angular/core';
import { Observable, finalize, shareReplay } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuthApi } from './auth.api';
import { AuthService } from './auth.service';
import { Session } from './auth.models';

/**
 * Guarantees a single in-flight refresh however many requests hit 401 together:
 * every caller shares the same observable, so a burst of 401s produces one refresh
 * call and one retry per queued request.
 */
@Injectable({ providedIn: 'root' })
export class RefreshCoordinator {
  private readonly api = inject(AuthApi);
  private readonly auth = inject(AuthService);
  private inFlight: Observable<Session> | null = null;

  refresh(): Observable<Session> {
    const token = this.auth.refreshToken();
    if (!token) throw new Error('No refresh token available');

    if (!this.inFlight) {
      this.inFlight = this.api.refresh(token).pipe(
        tap((session) => this.auth.setSession(session)),
        finalize(() => {
          this.inFlight = null;
        }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
    }
    return this.inFlight;
  }
}
