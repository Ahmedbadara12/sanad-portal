import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { MatMenuModule } from '@angular/material/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/toast/toast.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatMenuModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
})
export class AppShell {
  readonly auth = inject(AuthService);
  readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly menuOpen = signal(false);
  readonly initials = computed(() => {
    const user = this.auth.user();
    if (!user) return '';
    const source = this.i18n.lang() === 'ar' ? user.fullNameAr : user.fullNameEn;
    return source
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('');
  });

  readonly displayName = computed(() => {
    const user = this.auth.user();
    if (!user) return '';
    return this.i18n.lang() === 'ar' ? user.fullNameAr : user.fullNameEn;
  });

  readonly tenantName = computed(() => {
    const user = this.auth.user();
    if (!user) return '';
    return this.i18n.lang() === 'ar' ? user.tenant.nameAr : user.tenant.nameEn;
  });

  readonly navItems = computed(() => {
    const items = [
      { path: '/dashboard', labelKey: 'nav.dashboard', icon: 'grid', roles: null },
      { path: '/requests', labelKey: 'nav.requests', icon: 'list', roles: null },
      {
        path: '/requests/new',
        labelKey: 'nav.newRequest',
        icon: 'plus',
        roles: ['Requester', 'Admin'],
      },
    ];
    const role = this.auth.role();
    return items.filter((item) => !item.roles || (role && item.roles.includes(role)));
  });

  constructor() {
    // Route changes move focus to the main region, so keyboard and screen-reader users
    // land on the new page instead of staying on the link they just used.
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(() => {
        this.menuOpen.set(false);
        queueMicrotask(() => document.getElementById('main')?.focus());
      });

    effect(() => {
      document.documentElement.dataset['role'] = this.auth.role() ?? 'anonymous';
    });
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  setLang(lang: 'ar' | 'en'): void {
    this.i18n.set(lang);
  }

  signOut(): void {
    this.auth.clear();
    this.toast.info(this.i18n.t('auth.signedOut'), 'You are signed out.');
    void this.router.navigate(['/login']);
  }
}
