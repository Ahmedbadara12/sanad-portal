import { Injectable, inject } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';

/**
 * All dates and numbers go through Intl with the active locale, so Arabic gets Arabic
 * month names and grouping and English gets its own - no hardcoded formats anywhere.
 */
@Injectable({ providedIn: 'root' })
export class FormatService {
  private readonly i18n = inject(I18nService);

  private get locale(): string {
    // Latin digits keep table columns aligned in both languages; month and weekday names stay local.
    return `${this.i18n.locale()}-u-nu-latn`;
  }

  date(
    value: string | Date | null | undefined,
    style: 'short' | 'medium' | 'long' = 'medium',
  ): string {
    const date = toDate(value);
    if (!date) return '—';
    const options: Intl.DateTimeFormatOptions =
      style === 'short'
        ? { day: '2-digit', month: '2-digit', year: 'numeric' }
        : style === 'long'
          ? { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }
          : { day: 'numeric', month: 'short', year: 'numeric' };
    return new Intl.DateTimeFormat(this.locale, options).format(date);
  }

  relative(value: string | Date | null | undefined): string {
    const date = toDate(value);
    if (!date) return '—';
    const diffMs = date.getTime() - Date.now();
    const formatter = new Intl.RelativeTimeFormat(this.locale, { numeric: 'auto' });
    const abs = Math.abs(diffMs);
    if (abs < 60_000) return formatter.format(Math.round(diffMs / 1000), 'second');
    if (abs < 3_600_000) return formatter.format(Math.round(diffMs / 60_000), 'minute');
    if (abs < 86_400_000) return formatter.format(Math.round(diffMs / 3_600_000), 'hour');
    if (abs < 2_592_000_000) return formatter.format(Math.round(diffMs / 86_400_000), 'day');
    return formatter.format(Math.round(diffMs / 2_592_000_000), 'month');
  }

  number(value: number | null | undefined, options: Intl.NumberFormatOptions = {}): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '—';
    return new Intl.NumberFormat(this.locale, options).format(value);
  }

  currency(value: number | null | undefined, currency = 'EGP'): string {
    if (value === null || value === undefined) return '—';
    return new Intl.NumberFormat(this.locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  }

  percent(value: number): string {
    return new Intl.NumberFormat(this.locale, {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(value);
  }

  fileSize(bytes: number): string {
    if (bytes < 1024) return `${this.number(bytes)} B`;
    if (bytes < 1024 * 1024) return `${this.number(Math.round(bytes / 102.4) / 10)} KB`;
    return `${this.number(Math.round(bytes / 104857.6) / 10)} MB`;
  }
}

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
