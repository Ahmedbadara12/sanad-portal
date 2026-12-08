import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SanadDateField } from '../../shared/ui/date-field';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { FormatService } from '../../core/format/format.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/toast/toast.service';
import { AuditApi, AuditPage as AuditPageResult, AuditRow } from './audit.api';
import { SanadIcon } from '../../shared/ui/icon';

const EVENT_TYPES = [
  'created',
  'submitted',
  'in_review',
  'approved',
  'rejected',
  'commented',
  'updated',
];

/**
 * The audit log: every recorded event on a request in this tenant, filterable by what happened,
 * who did it and when, with the same view exportable as CSV for an auditor.
 */
@Component({
  selector: 'app-audit-page',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, SanadIcon, SanadDateField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audit.page.html',
})
export class AuditPage {
  private readonly api = inject(AuditApi);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly i18n = inject(I18nService);
  readonly format = inject(FormatService);

  readonly actor = new FormControl('', { nonNullable: true });
  readonly rows = signal<AuditRow[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly totalPages = signal(0);
  readonly typeFilter = signal('');
  readonly fromFilter = signal('');
  readonly toFilter = signal('');
  readonly loading = signal(true);
  readonly loadError = signal<ApiError | null>(null);
  readonly exporting = signal(false);

  readonly types = EVENT_TYPES;
  readonly filtered = computed(() =>
    Boolean(this.typeFilter() || this.actor.value || this.fromFilter() || this.toFilter()),
  );

  constructor() {
    this.actor.valueChanges
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => this.apply({ actor: value || null, page: 1 }));

    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const actor = params.get('actor') ?? '';
      if (actor !== this.actor.value) this.actor.setValue(actor, { emitEvent: false });
      this.typeFilter.set(params.get('type') ?? '');
      this.fromFilter.set(params.get('from') ?? '');
      this.toFilter.set(params.get('to') ?? '');
      this.load(Number(params.get('page') ?? 1));
    });
  }

  title(row: AuditRow): string {
    return this.i18n.lang() === 'ar' ? row.titleAr : row.titleEn;
  }

  actorName(row: AuditRow): string {
    return this.i18n.lang() === 'ar' ? row.actorAr : row.actorEn;
  }

  note(row: AuditRow): string {
    return (this.i18n.lang() === 'ar' ? row.noteAr : row.noteEn) ?? '';
  }

  message(error: ApiError | null): string {
    if (!error) return '';
    return this.i18n.lang() === 'ar' ? error.messageAr : error.messageEn;
  }

  setType(type: string): void {
    this.apply({ type: type || null, page: 1 });
  }

  setDate(which: 'from' | 'to', value: string): void {
    this.apply({ [which]: value || null, page: 1 });
  }

  goToPage(page: number): void {
    if (page < 1 || (this.totalPages() && page > this.totalPages())) return;
    this.apply({ page });
  }

  clearFilters(): void {
    this.apply({ type: null, actor: null, from: null, to: null, page: 1 });
  }

  export(): void {
    this.exporting.set(true);
    this.api.exportCsv(this.query()).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `sanad-audit-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
        this.exporting.set(false);
        this.toast.success('تم تصدير السجل', 'Audit log exported');
      },
      error: () => {
        this.exporting.set(false);
        this.toast.error('تعذر تصدير السجل', 'Could not export the audit log');
      },
    });
  }

  private query(): { type: string; actor: string; from: string; to: string; page: number } {
    return {
      type: this.typeFilter(),
      actor: this.actor.value,
      from: this.fromFilter(),
      to: this.toFilter(),
      page: this.page(),
    };
  }

  private apply(changes: Record<string, string | number | null>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: changes,
      queryParamsHandling: 'merge',
    });
  }

  private load(page: number): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.list({ ...this.query(), page }).subscribe({
      next: (result: AuditPageResult) => {
        this.rows.set(result.items);
        this.total.set(result.total);
        this.page.set(result.page);
        this.totalPages.set(result.totalPages);
        this.loading.set(false);
      },
      error: (error: ApiError) => {
        this.loadError.set(error);
        this.loading.set(false);
      },
    });
  }
}
