import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SanadDateField } from './date-field';

describe('SanadDateField', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SanadDateField],
      providers: [provideTranslateService({ lang: 'en' })],
    }).compileComponents();
  });

  function setup(value = '') {
    const fixture = TestBed.createComponent(SanadDateField);
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    return { fixture, input };
  }

  function type(input: HTMLInputElement, fixture: { detectChanges: () => void }, text: string) {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('shows an ISO value as dd/mm/yyyy', () => {
    const { input } = setup('2026-12-08');
    expect(input.value).toBe('08/12/2026');
  });

  it('masks digits as they are typed and emits ISO', () => {
    const { fixture, input } = setup();
    const seen: string[] = [];
    fixture.componentInstance.valueChange.subscribe((iso) => seen.push(iso));
    type(input, fixture, '08122026');
    expect(input.value).toBe('08/12/2026');
    expect(seen).toEqual(['2026-12-08']);
  });

  it('accepts Arabic-Indic digits', () => {
    const { fixture, input } = setup();
    const seen: string[] = [];
    fixture.componentInstance.valueChange.subscribe((iso) => seen.push(iso));
    type(input, fixture, '٠٨/١٢/٢٠٢٦');
    expect(seen).toEqual(['2026-12-08']);
  });

  it('rejects a day that does not exist', () => {
    const { fixture, input } = setup();
    const seen: string[] = [];
    fixture.componentInstance.valueChange.subscribe((iso) => seen.push(iso));
    type(input, fixture, '31022026');
    expect(seen).toEqual([]);
    expect(fixture.componentInstance.invalid()).toBe(true);
  });
});
