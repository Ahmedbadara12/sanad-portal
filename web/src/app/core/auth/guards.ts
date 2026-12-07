import { inject } from '@angular/core';
import { CanDeactivateFn, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { AuthService } from './auth.service';
import { Role } from './auth.models';
import { ConfirmDialog } from '../../shared/ui/confirm-dialog';

export const authGuard = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAuthenticated()) return true;
  return router.createUrlTree(['/login'], { queryParams: { returnUrl: router.url } });
};

export const guestGuard = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.isAuthenticated() ? router.createUrlTree(['/dashboard']) : true;
};

export const roleGuard =
  (...roles: Role[]) =>
  () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    if (!auth.isAuthenticated())
      return router.createUrlTree(['/login'], { queryParams: { returnUrl: router.url } });
    return auth.hasRole(...roles) ? true : router.createUrlTree(['/requests']);
  };

export interface CanLeaveUnsaved {
  hasUnsavedChanges(): boolean;
}

/** Asks before dropping a half-filled wizard. */
export const unsavedChangesGuard: CanDeactivateFn<CanLeaveUnsaved> = (component) => {
  if (!component?.hasUnsavedChanges?.()) return true;
  const dialog = inject(MatDialog);
  return dialog
    .open(ConfirmDialog, {
      data: {
        titleKey: 'wizard.unsavedTitle',
        bodyKey: 'wizard.unsavedBody',
        confirmKey: 'wizard.leave',
        cancelKey: 'wizard.stay',
        tone: 'danger',
      },
      autoFocus: 'dialog',
      restoreFocus: true,
    })
    .afterClosed();
};
