import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { SanadIcon } from '../../shared/ui/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError } from '../../core/api/api-error';
import { AiService, ReportsAnswer } from '../../core/ai/ai.service';
import { FormatService } from '../../core/format/format.service';
import { ChartPoint, ChartSeries, SanadChart } from '../../shared/ui/chart';
import { SanadDateField } from '../../shared/ui/date-field';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/toast/toast.service';
import { CountRow, Report, ReportsApi } from './reports.api';

type Preset = '30' | '90' | '365';

/**
 * Reports over a chosen window: what came in, what was decided, how long it took, and where the
 * volume sits. The window lives in the URL so a report someone is looking at can be shared.
 */
@Component({
  selector: 'app-reports-page',
  imports: [TranslatePipe, SanadIcon, SanadChart, SanadDateField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports.page.html',
  styleUrl: './reports.page.scss',
})
export class ReportsPage {
  private readonly api = inject(ReportsApi);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly ai = inject(AiService);
  readonly i18n = inject(I18nService);
  readonly format = inject(FormatService);

  readonly report = signal<Report | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<ApiError | null>(null);
  readonly exporting = signal(false);
  readonly question = signal('');
  readonly answer = signal<ReportsAnswer | null>(null);
  readonly asking = signal(false);
  readonly askError = signal('');
  readonly from = signal('');
  readonly to = signal('');
  readonly preset = signal<Preset>('30');

  readonly presets: Preset[] = ['30', '90', '365'];
  readonly maxCount = computed(() => {
    const rows = this.report()?.byStatus ?? [];
    return rows.reduce((max, row) => Math.max(max, row.count), 0) || 1;
  });
  readonly statusPoints = computed<ChartPoint[]>(() =>
    (this.report()?.byStatus ?? []).map((row) => ({
      label: this.statusLabel(row.status),
      value: row.count,
    })),
  );

  readonly typePoints = computed<ChartPoint[]>(() =>
    (this.report()?.byType ?? []).map((row) => ({
      label: this.typeLabel(row.status),
      value: row.count,
    })),
  );

  readonly priorityPoints = computed<ChartPoint[]>(() =>
    (this.report()?.byPriority ?? []).map((row) => ({
      label: this.priorityLabel(row.status),
      value: row.count,
    })),
  );

  readonly volumeLabels = computed<string[]>(() =>
    (this.report()?.dailyVolume ?? []).map((point) => this.dayLabel(point.date)),
  );

  /** A long window reads as noise day by day, so 30 and 90 days show a 7-day average over the raw line. */
  private readonly smooth = computed(() => (this.report()?.dailyVolume ?? []).length > 10);

  readonly volumeSeries = computed<ChartSeries[]>(() => {
    const rows = this.report()?.dailyVolume ?? [];
    const build = (label: string, colour: string, pick: (row: (typeof rows)[number]) => number) => {
      const raw = rows.map(pick);
      return {
        label,
        color: colour,
        values: this.smooth() ? this.rolling(raw, 7) : raw,
        backdrop: this.smooth() ? raw : undefined,
      } satisfies ChartSeries;
    };
    return [
      build(this.i18n.t('charts.submitted'), '#0f6b57', (row) => row.submitted),
      build(this.i18n.t('charts.decided'), '#b9762f', (row) => row.decided),
    ];
  });

  /** The dashed reference line: the average day in the window for incoming requests. */
  readonly volumeReference = computed<number | null>(() => {
    const values = this.volumeSeries()[0]?.values ?? [];
    if (!values.length) return null;
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return Math.round(mean * 10) / 10;
  });

  readonly empty = computed(() => !this.loading() && (this.report()?.total ?? 0) === 0);

  constructor() {
    this.ai.loadStatus();
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const today = new Date();
      const to = params.get('to') ?? today.toISOString().slice(0, 10);
      const from = params.get('from') ?? this.daysAgo(today, 29);
      this.from.set(from);
      this.to.set(to);
      this.preset.set((params.get('preset') as Preset) ?? '30');
      this.load(from, to);
    });
  }

  ask(): void {
    const question = this.question().trim();
    if (question.length < 3 || this.asking()) return;
    this.asking.set(true);
    this.askError.set('');
    this.answer.set(null);
    this.ai.ask(this.from(), this.to(), question, this.i18n.lang()).subscribe({
      next: (answer) => {
        this.answer.set(answer);
        this.asking.set(false);
      },
      error: (error: ApiError) => {
        this.askError.set(this.message(error));
        this.asking.set(false);
      },
    });
  }

  setQuestion(value: string): void {
    this.question.set(value);
  }

  setPreset(preset: Preset): void {
    const today = new Date();
    const days = Number(preset) - 1;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        from: this.daysAgo(today, days),
        to: today.toISOString().slice(0, 10),
        preset,
      },
      queryParamsHandling: 'merge',
    });
  }

  setDate(which: 'from' | 'to', value: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [which]: value || null, preset: null },
      queryParamsHandling: 'merge',
    });
  }

  barWidth(row: CountRow): string {
    return `${Math.round((row.count / this.maxCount()) * 100)}%`;
  }

  statusLabel(key: string): string {
    return this.i18n.t('status.' + key);
  }

  typeLabel(key: string): string {
    return this.i18n.t('type.' + key);
  }

  priorityLabel(key: string): string {
    return this.i18n.t('priority.' + key);
  }

  requesterName(row: { nameAr: string; nameEn: string }): string {
    return this.i18n.lang() === 'ar' ? row.nameAr : row.nameEn;
  }

  message(error: ApiError | null): string {
    if (!error) return '';
    return this.i18n.lang() === 'ar' ? error.messageAr : error.messageEn;
  }

  retry(): void {
    this.load(this.from(), this.to());
  }

  export(): void {
    this.exporting.set(true);
    this.api.exportCsv(this.from(), this.to()).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `sanad-report-${this.from()}-${this.to()}.csv`;
        link.click();
        URL.revokeObjectURL(url);
        this.exporting.set(false);
        this.toast.success('تم تصدير التقرير', 'Report exported');
      },
      error: () => {
        this.exporting.set(false);
        this.toast.error('تعذر تصدير التقرير', 'Could not export the report');
      },
    });
  }

  /** Trailing average: each point averages the days up to and including itself. */
  private rolling(values: number[], window: number): number[] {
    return values.map((_, index) => {
      const from = Math.max(0, index - window + 1);
      const slice = values.slice(from, index + 1);
      const mean = slice.reduce((sum, value) => sum + value, 0) / slice.length;
      return Math.round(mean * 100) / 100;
    });
  }

  private dayLabel(iso: string): string {
    const date = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat(this.i18n.lang() === 'ar' ? 'ar-EG' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      timeZone: 'UTC',
    }).format(date);
  }

  private daysAgo(from: Date, days: number): string {
    const date = new Date(from);
    date.setDate(date.getDate() - days);
    return date.toISOString().slice(0, 10);
  }

  private load(from: string, to: string): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.load(from, to).subscribe({
      next: (report) => {
        this.report.set(report);
        this.loading.set(false);
      },
      error: (error: ApiError) => {
        this.loadError.set(error);
        this.loading.set(false);
      },
    });
  }
}
