import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { FormatService } from './format.service';
import { I18nService } from '../i18n/i18n.service';
import { Lang } from '../i18n/translations';

/** The service only reads the active locale, so a tiny stand-in keeps this test about Intl. */
class FakeI18n {
  private readonly current: Lang;
  constructor(lang: Lang) {
    this.current = lang;
  }
  readonly locale = () => (this.current === 'ar' ? 'ar-EG' : 'en-GB');
  readonly lang = () => this.current;
}

function make(lang: Lang): FormatService {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [FormatService, { provide: I18nService, useValue: new FakeI18n(lang) }],
  });
  return TestBed.inject(FormatService);
}

describe('FormatService', () => {
  const iso = '2026-03-09T13:45:00.000Z';

  it('formats dates with the locale month names in both languages', () => {
    const arabic = make('ar').date(iso, 'medium');
    const english = make('en').date(iso, 'medium');

    expect(english).toContain('Mar');
    expect(arabic).not.toBe(english);
    expect(arabic).toMatch(/[\u0600-\u06FF]/); // Arabic script, so the locale really switched
  });

  it('keeps Latin digits so table columns line up in Arabic', () => {
    expect(make('ar').number(1234567)).toBe('1,234,567');
  });

  it('formats money as currency with no decimals', () => {
    const value = make('en').currency(1500, 'EGP');
    expect(value).toContain('1,500');
    expect(value).not.toContain('.00');
  });

  it('renders an em dash for missing values instead of "Invalid Date"', () => {
    const service = make('en');
    expect(service.date(null)).toBe('—');
    expect(service.date('not-a-date')).toBe('—');
    expect(service.currency(null)).toBe('—');
  });

  it('describes relative time in the past and the future', () => {
    const service = make('en');
    const inThreeHours = new Date(Date.now() + 3 * 3600_000).toISOString();
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();

    expect(service.relative(inThreeHours)).toContain('hour');
    expect(service.relative(twoDaysAgo)).toContain('day');
  });

  it('scales file sizes to B, KB and MB', () => {
    const service = make('en');
    expect(service.fileSize(512)).toBe('512 B');
    expect(service.fileSize(2048)).toBe('2 KB');
    expect(service.fileSize(5 * 1024 * 1024)).toBe('5 MB');
  });
});
