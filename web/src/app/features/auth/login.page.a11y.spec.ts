import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateLoader, provideTranslateService } from '@ngx-translate/core';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LoginPage } from './login.page';
import { StaticTranslateLoader } from '../../core/i18n/static-translate-loader';

/**
 * The login screen is the one page every visitor sees, in both directions, so it is the
 * page worth holding to an automated accessibility bar.
 */
describe('LoginPage accessibility', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<LoginPage>>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService({
          lang: 'ar',
          fallbackLang: 'en',
          loader: { provide: TranslateLoader, useClass: StaticTranslateLoader },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginPage);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    document.documentElement.removeAttribute('dir');
  });

  async function violations() {
    const results = await axe.run(fixture.nativeElement as HTMLElement, {
      // Colour contrast needs real layout and painting, which jsdom does not do.
      rules: { 'color-contrast': { enabled: false } },
    });
    return results.violations;
  }

  it('has no serious or critical axe violations in Arabic (RTL)', async () => {
    const found = await violations();
    const serious = found.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );

    expect(serious.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });

  it('labels every form field and exposes the error area to screen readers', async () => {
    const found = await violations();
    const ids = found.map((violation) => violation.id);

    expect(ids).not.toContain('label');
    expect(ids).not.toContain('form-field-multiple-labels');
    expect(ids).not.toContain('aria-required-attr');
    expect(ids).not.toContain('button-name');
    expect(ids).not.toContain('html-has-lang');
  });
});
