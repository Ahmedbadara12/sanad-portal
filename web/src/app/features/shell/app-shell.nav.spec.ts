import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppShell } from './app-shell';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/toast/toast.service';
import { NotificationsApi } from '../notifications/notifications.api';
import { StaticTranslateLoader } from '../../core/i18n/static-translate-loader';

/**
 * The sidebar is the app's only way between screens. A refactor once left it
 * rendering nothing at all, so this holds it to the basics: every entry is a
 * real link, every entry draws its icon, a click routes, and the current page
 * is marked active.
 */
describe('AppShell navigation', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<AppShell>>;

  beforeEach(async () => {
    const lang = signal<'ar' | 'en'>('en');
    const auth = {
      user: signal({
        fullNameAr: 'منال عبد الرحمن',
        fullNameEn: 'Manal Abdelrahman',
        email: 'admin@sanad.demo',
        tenant: { nameAr: 'أمانة', nameEn: 'Amanah' },
      }),
      role: signal<string | null>('Admin'),
      isAuthenticated: () => true,
      clear: () => undefined,
    };
    const i18n = { lang, set: (value: 'ar' | 'en') => lang.set(value), t: (key: string) => key };

    await TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideTranslateService({
          lang: 'en',
          fallbackLang: 'en',
          loader: { provide: TranslateLoader, useClass: StaticTranslateLoader },
        }),
        { provide: AuthService, useValue: auth },
        { provide: I18nService, useValue: i18n },
        { provide: ToastService, useValue: { info: () => undefined } },
        { provide: NotificationsApi, useValue: { unread: signal(0), count: () => of({}) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AppShell);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  });

  function links(): HTMLAnchorElement[] {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('nav a'));
  }

  it('renders one routable link per navigation entry', () => {
    const entries = links();
    expect(entries.length).toBeGreaterThan(4);
    for (const link of entries) {
      expect(link.getAttribute('href')).toBeTruthy();
    }
  });

  it('draws an icon inside every entry', () => {
    const entries = links();
    const icons = (fixture.nativeElement as HTMLElement).querySelectorAll('nav sanad-icon svg');
    expect(icons.length).toBe(entries.length);
  });

  it('routes when an entry is clicked and marks it current', async () => {
    const router = TestBed.inject(Router);
    const target = links().find((link) => link.getAttribute('href') === '/reports');
    expect(target).toBeTruthy();

    target!.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(router.url).toBe('/reports');
    const active = links().find((link) => link.getAttribute('href') === '/reports');
    expect(active?.classList.contains('is-active')).toBe(true);
    expect(active?.getAttribute('aria-current')).toBe('page');
  });
});
