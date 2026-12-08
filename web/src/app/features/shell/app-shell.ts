import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink, RouterOutlet, NavigationEnd } from '@angular/router';
import { SanadIcon } from '../../shared/ui/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs/operators';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/toast/toast.service';
import { NotificationsApi } from '../notifications/notifications.api';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, SanadIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
})
export class AppShell {
  readonly auth = inject(AuthService);
  readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly notifications = inject(NotificationsApi);

  readonly menuOpen = signal(false);

  /** Nav item keys stay semantic; this maps them onto the Lucide icon names. */
  iconName(icon: string): string {
    switch (icon) {
      case 'grid':
        return 'layout-dashboard';
      case 'list':
        return 'list-filter';
      case 'people':
        return 'users';
      case 'chart':
        return 'chart-column';
      case 'shield':
        return 'shield-check';
      case 'help':
        return 'help-circle';
      default:
        return icon;
    }
  }
  readonly userMenuOpen = signal(false);
  readonly sidebar = viewChild<ElementRef<HTMLElement>>('sidebar');
  readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeMenuBtn');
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

  readonly unread = this.notifications.unread;

  /** The current URL, tracked so the rail can mark exactly one entry. */
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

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
      {
        path: '/users',
        labelKey: 'nav.users',
        icon: 'people',
        roles: ['Officer', 'Admin'],
      },
      {
        path: '/reports',
        labelKey: 'nav.reports',
        icon: 'chart',
        roles: ['Officer', 'Admin'],
      },
      {
        path: '/audit',
        labelKey: 'nav.audit',
        icon: 'shield',
        roles: ['Officer', 'Admin'],
      },
      { path: '/notifications', labelKey: 'nav.notifications', icon: 'bell', roles: null },
      { path: '/profile', labelKey: 'nav.profile', icon: 'user', roles: null },
      { path: '/help', labelKey: 'nav.help', icon: 'help', roles: null },
    ];
    const role = this.auth.role();
    return items.filter((item) => !item.roles || (role && item.roles.includes(role)));
  });

  /**
   * One entry is current, even when two paths could match: the wizard lives under
   * /requests/new, so the longest matching path wins instead of both lighting up.
   */
  readonly activePath = computed(() => {
    const url = this.currentUrl().split('?')[0].split('#')[0];
    const matches = this.navItems()
      .map((item) => item.path)
      .filter((path) => url === path || url.startsWith(path + '/'));
    return matches.sort((a, b) => b.length - a.length)[0] ?? null;
  });

  constructor() {
    // The badge is shell chrome: fetch it once on boot, the notifications page keeps it honest.
    if (this.auth.isAuthenticated()) {
      this.notifications.count().subscribe({ next: () => undefined, error: () => undefined });
    }

    // A drawer on a phone is a modal surface: lock the page behind it, move focus into it,
    // and give it back to the menu button when it closes.
    effect(() => {
      const open = this.menuOpen();
      document.body.classList.toggle('drawer-open', open);
      if (open) {
        queueMicrotask(() => this.closeButton()?.nativeElement.focus());
      } else if (
        document.activeElement &&
        this.sidebar()?.nativeElement.contains(document.activeElement)
      ) {
        this.menuButton()?.nativeElement.focus();
      }
    });

    // Escape closes the drawer. A plain document listener keeps this working no matter
    // which control inside the drawer has focus.
    document.addEventListener('keydown', (event) => this.onEscape(event));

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

  toggleUserMenu(event: Event): void {
    event.stopPropagation();
    this.userMenuOpen.update((open) => !open);
  }

  @HostListener('document:click')
  closeUserMenu(): void {
    if (this.userMenuOpen()) this.userMenuOpen.set(false);
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  onEscape(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    if (this.userMenuOpen()) this.userMenuOpen.set(false);
    if (this.menuOpen()) this.closeMenu();
  }

  /** Keeps Tab inside the open drawer instead of letting it wander onto the page behind. */
  trapFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !this.menuOpen()) return;

    const focusables = this.sidebar()?.nativeElement.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (!focusables?.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || !this.sidebar()?.nativeElement.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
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
