import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { I18nService } from '../i18n/i18n.service';
import { ToastService } from '../toast/toast.service';
import { normalizeError } from './api-error';

/**
 * Last line of defence: anything the store does not handle itself still produces one readable
 * message instead of a silent failure. 4xx stays with the caller, who knows the screen context.
 */
export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  const toast = inject(ToastService);
  const i18n = inject(I18nService);

  return next(request).pipe(
    catchError((error: unknown) => {
      const normalised = normalizeError(error);
      const isAuthCall = request.url.includes('/api/auth/');
      const worthAnnouncing = !isAuthCall && (normalised.network || normalised.status >= 500);

      if (worthAnnouncing) {
        toast.error(normalised.messageAr, normalised.messageEn);
      }

      return throwError(() => (error instanceof HttpErrorResponse ? error : normalised));
    }),
  );
};
