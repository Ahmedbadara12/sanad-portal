import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard, unsavedChangesGuard } from './core/auth/guards';

/**
 * Every page is a lazily loaded standalone component: the first paint ships the shell and the
 * login screen only, and each feature becomes its own chunk (see the build budgets in angular.json).
 */
export const routes: Routes = [
  {
    path: 'login',
    title: 'تسجيل الدخول · سند',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'verify',
    title: 'التحقق من خطاب · سند',
    loadComponent: () => import('./features/verify/verify.page').then((m) => m.VerifyPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./features/shell/app-shell').then((m) => m.AppShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'لوحة المتابعة · سند',
        loadComponent: () =>
          import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'requests',
        title: 'الطلبات · سند',
        loadComponent: () =>
          import('./features/requests/list/requests-list.page').then((m) => m.RequestsListPage),
      },
      {
        path: 'requests/new',
        title: 'طلب جديد · سند',
        canActivate: [roleGuard('Requester', 'Admin')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./features/requests/wizard/request-wizard.page').then((m) => m.RequestWizardPage),
      },
      {
        path: 'requests/:id',
        title: 'تفاصيل الطلب · سند',
        loadComponent: () =>
          import('./features/requests/detail/request-detail.page').then((m) => m.RequestDetailPage),
      },
      {
        path: 'reports',
        loadComponent: () => import('./features/reports/reports.page').then((m) => m.ReportsPage),
        title: 'Reports',
        canActivate: [roleGuard('Officer', 'Admin')],
      },
      {
        path: 'audit',
        loadComponent: () => import('./features/audit/audit.page').then((m) => m.AuditPage),
        title: 'Audit log',
        canActivate: [roleGuard('Officer', 'Admin')],
      },
      {
        path: 'users',
        loadComponent: () => import('./features/users/users.page').then((m) => m.UsersPage),
        title: 'Users',
        canActivate: [roleGuard('Officer', 'Admin')],
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./features/notifications/notifications.page').then((m) => m.NotificationsPage),
        title: 'Notifications',
      },
      {
        path: 'help',
        loadComponent: () => import('./features/help/help.page').then((m) => m.HelpPage),
        title: 'Help',
      },
      {
        path: 'profile',
        title: 'الملف الشخصي · سند',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./features/profile/profile.page').then((m) => m.ProfilePage),
      },
      { path: 'queue', pathMatch: 'full', redirectTo: 'requests' },
    ],
  },
  { path: '**', redirectTo: '' },
];
