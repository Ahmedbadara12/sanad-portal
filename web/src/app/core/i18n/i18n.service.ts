import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { DEFAULT_LANG, Lang } from './translations';

const STORAGE_KEY = 'sanad.lang';

/**
 * Owns the active language and the document direction. Every component reads direction
 * from here rather than from CSS hacks, so RTL is a real layout flip, not a mirror trick.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly translate = inject(TranslateService);
  private readonly current = signal<Lang>(readStoredLang());

  readonly lang = this.current.asReadonly();
  readonly dir = computed<'rtl' | 'ltr'>(() => (this.current() === 'ar' ? 'rtl' : 'ltr'));
  readonly isRtl = computed(() => this.dir() === 'rtl');
  readonly locale = computed(() => (this.current() === 'ar' ? 'ar-EG' : 'en-GB'));

  constructor() {
    effect(() => this.apply(this.current()));
  }

  set(lang: Lang): void {
    this.current.set(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* storage disabled */
    }
  }

  toggle(): void {
    this.set(this.current() === 'ar' ? 'en' : 'ar');
  }

  t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  /** Picks the Arabic or English copy of user data (names, titles). */
  pick(arValue: string, enValue: string): string {
    return this.current() === 'ar' ? arValue || enValue : enValue || arValue;
  }

  private apply(lang: Lang): void {
    this.translate.use(lang);
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    root.dataset['lang'] = lang;
    document.title =
      lang === 'ar' ? 'سند — منصة الطلبات والاعتمادات' : 'Sanad — Requests and approvals';
  }
}

function readStoredLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'ar' || stored === 'en') return stored;
  } catch {
    /* ignore */
  }
  return DEFAULT_LANG;
}
