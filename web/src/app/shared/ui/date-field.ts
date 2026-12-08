import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * A masked dd/mm/yyyy text field. Native date inputs render their own placeholder in the
 * browser's locale, which reads mm/dd/yyyy on the Arabic page, so every date in the app is
 * this field instead: digits are typed or pasted (Arabic-Indic digits included) and the value
 * that leaves it is always ISO yyyy-mm-dd.
 */
@Component({
  selector: 'sanad-date-field',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      class="ui-input num text-start"
      type="text"
      inputmode="numeric"
      autocomplete="off"
      maxlength="10"
      dir="ltr"
      [id]="fieldId()"
      [value]="text()"
      [placeholder]="'date.placeholder' | translate"
      [attr.aria-label]="ariaLabel() || null"
      [attr.aria-invalid]="invalid() ? 'true' : null"
      (input)="onInput($event)"
      (blur)="onBlur()"
    />
    @if (invalid()) {
      <span class="ui-hint text-danger">{{ 'date.invalid' | translate }}</span>
    }
  `,
})
export class SanadDateField {
  /** ISO date, yyyy-mm-dd. */
  readonly value = input<string>('');
  readonly fieldId = input<string>('');
  readonly ariaLabel = input<string>('');
  readonly valueChange = output<string>();

  readonly text = signal('');
  readonly invalid = signal(false);
  private readonly shown = computed(() => this.value());

  constructor() {
    effect(() => {
      const iso = this.shown();
      if (this.toIso(this.text()) !== iso) {
        this.text.set(this.toDisplay(iso));
        this.invalid.set(false);
      }
    });
  }

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = this.digitsOf(input.value);
    const masked = this.mask(digits);
    this.text.set(masked);
    input.value = masked;

    const iso = this.toIso(masked);
    if (iso) {
      this.invalid.set(false);
      this.valueChange.emit(iso);
    } else {
      this.invalid.set(digits.length === 8);
    }
  }

  onBlur(): void {
    const iso = this.toIso(this.text());
    if (!iso && this.text().length > 0) this.invalid.set(true);
  }

  private digitsOf(raw: string): string {
    return raw
      .split('')
      .map((character) => {
        const index = ARABIC_DIGITS.indexOf(character);
        if (index >= 0) return String(index);
        const persian = '۰۱۲۳۴۵۶۷۸۹'.indexOf(character);
        if (persian >= 0) return String(persian);
        return character;
      })
      .filter((character) => character >= '0' && character <= '9')
      .join('')
      .slice(0, 8);
  }

  private mask(digits: string): string {
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  }

  private toDisplay(iso: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  }

  private toIso(masked: string): string {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(masked);
    if (!match) return '';
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return '';
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
}
