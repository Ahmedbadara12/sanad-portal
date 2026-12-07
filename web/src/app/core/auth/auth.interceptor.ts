import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { RefreshCoordinator } from './refresh-coordinator';

const AUTH_ENDPOINTS = ['/api/auth/login', '/api/auth/refresh'];

/**
 * Attaches the bearer token; on a 401 it refreshes once and replays the failed request,
 * or signs out and returns to the requested URL when the refresh itself fails.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const coordinator = inject(RefreshCoordinator);
  const router = inject(Router);

  const isAuthCall = AUTH_ENDPOINTS.some((path) => request.url.includes(path));
  const token = auth.accessToken();

  const authorised =
    token && !isAuthCall
      ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : request;

  return next(authorised).pipe(
    catchError((error: unknown) => {
      const is401 = error instanceof HttpErrorResponse && error.status === 401;
      if (!is401 || isAuthCall || !auth.refreshToken()) return throwError(() => error);

      return coordinator.refresh().pipe(
        switchMap((session) =>
          next(request.clone({ setHeaders: { Authorization: `Bearer ${session.accessToken}` } })),
        ),
        catchError((refreshError: unknown) => {
          auth.clear();
          const returnUrl = router.url;
          void router.navigate(['/login'], {
            queryParams: returnUrl.startsWith('/login') ? {} : { returnUrl },
          });
          return throwError(() => refreshError);
        }),
      );
    }),
  );
};
