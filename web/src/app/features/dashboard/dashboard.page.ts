import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { FormatService } from '../../core/format/format.service';
import { I18nService } from '../../core/i18n/i18n.service';
import {
  DashboardSummary,
  RequestQuery,
  RequestSummary,
  ThroughputPoint,
} from '../../store/requests/models';
import { RequestsApi } from '../../store/requests/requests.api';
import { StatusBadge } from '../../shared/ui/status-badge';
import { ThroughputChart } from './throughput-chart';

@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink, TranslatePipe, StatusBadge, ThroughputChart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  private readonly api = inject(RequestsApi);
  readonly format = inject(FormatService);
  readonly i18n = inject(I18nService);
  readonly auth = inject(AuthService);

  readonly summary = signal<DashboardSummary | null>(null);
  readonly throughput = signal<ThroughputPoint[]>([]);
  readonly recent = signal<RequestSummary[]>([]);
  readonly loading = signal(true);
  readonly error = signal<ApiError | null>(null);
  readonly slow = signal(false);

  readonly firstName = computed(() => {
    const user = this.auth.user();
    if (!user) return '';
    const name = this.i18n.lang() === 'ar' ? user.fullNameAr : user.fullNameEn;
    return name.split(' ')[0];
  });

  readonly kpis = computed(() => {
    const summary = this.summary();
    if (!summary) return [];
    return [
      {
        key: 'dashboard.kpi.open',
        value: this.format.number(summary.open),
        tone: 'brand',
        hint: null,
      },
      {
        key: 'dashboard.kpi.awaiting',
        value: this.format.number(summary.awaitingDecision),
        tone: 'info',
        hint: null,
      },
      {
        key: 'dashboard.kpi.decidedToday',
        value: this.format.number(summary.decidedToday),
        tone: 'success',
        hint: null,
      },
      {
        key: 'dashboard.kpi.sla',
        value: this.format.number(summary.breachingSla),
        tone: summary.breachingSla > 0 ? 'danger' : 'neutral',
        hint: null,
      },
      {
        key: 'dashboard.kpi.avgHours',
        value: this.format.number(summary.avgDecisionHours),
        tone: 'neutral',
        hint: this.i18n.t('dashboard.kpi.avgHoursUnit'),
      },
    ];
  });

  readonly statusRows = computed(() => this.summary()?.byStatus ?? []);

  readonly maxStatusCount = computed(() =>
    Math.max(1, ...this.statusRows().map((row) => row.count)),
  );

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.slow.set(false);
    const timer = setTimeout(() => this.slow.set(true), 4000);

    this.api.summary().subscribe({
      next: (summary) => {
        clearTimeout(timer);
        this.summary.set(summary);
        this.loading.set(false);
      },
      error: (error: ApiError) => {
        clearTimeout(timer);
        this.error.set(error);
        this.loading.set(false);
      },
    });

    this.api.throughput(14).subscribe({
      next: (points) => this.throughput.set(points),
      error: () => this.throughput.set([]),
    });

    this.api.list({ ...emptyQuery(), pageSize: 6, sort: 'submittedAt:desc' }).subscribe({
      next: (page) => this.recent.set(page.items),
      error: () => this.recent.set([]),
    });
  }

  title(row: RequestSummary): string {
    return this.i18n.pick(row.titleAr, row.titleEn);
  }

  barWidth(count: number): number {
    return Math.round((count / this.maxStatusCount()) * 100);
  }
}

function emptyQuery(): RequestQuery {
  return {
    page: 1,
    pageSize: 6,
    sort: 'submittedAt:desc',
    status: [],
    type: [],
    priority: [],
    q: '',
    from: null,
    to: null,
    mine: false,
  };
}
