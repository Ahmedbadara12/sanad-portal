import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { SanadIcon } from '../../../shared/ui/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { AiService, TriageItem } from '../../../core/ai/ai.service';
import { ToastService } from '../../../core/toast/toast.service';
import { BulkResult, SavedView, ViewsApi } from './views.api';
import { FormatService } from '../../../core/format/format.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { RequestsActions } from '../../../store/requests/requests.actions';
import {
  DEFAULT_QUERY,
  RequestPriority,
  RequestQuery,
  RequestStatus,
  RequestSummary,
  SortField,
} from '../../../store/requests/models';
import {
  selectAllRequests,
  selectFacets,
  selectHasActiveFilters,
  selectIsListLoading,
  selectListError,
  selectListStatus,
  selectQuery,
  selectTotal,
  selectTotalPages,
} from '../../../store/requests/requests.selectors';
import { PriorityBadge, StatusBadge } from '../../../shared/ui/status-badge';

const STATUSES: RequestStatus[] = [
  'Draft',
  'Submitted',
  'InReview',
  'Approved',
  'Rejected',
  'Cancelled',
];
const PRIORITIES: RequestPriority[] = ['Low', 'Normal', 'High', 'Urgent'];
const TYPES = ['LICENSE_RENEWAL', 'HR_LEAVE', 'CLAIM', 'ATTESTATION', 'MAINTENANCE'];

@Component({
  selector: 'app-requests-list-page',
  imports: [ReactiveFormsModule, TranslatePipe, StatusBadge, PriorityBadge, SanadIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './requests-list.page.html',
  styleUrl: './requests-list.page.scss',
})
export class RequestsListPage {
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly format = inject(FormatService);
  readonly i18n = inject(I18nService);
  readonly auth = inject(AuthService);
  private readonly viewsApi = inject(ViewsApi);
  private readonly toast = inject(ToastService);
  readonly ai = inject(AiService);

  readonly rows = this.store.selectSignal(selectAllRequests);
  readonly total = this.store.selectSignal(selectTotal);
  readonly totalPages = this.store.selectSignal(selectTotalPages);
  readonly status = this.store.selectSignal(selectListStatus);
  readonly loading = this.store.selectSignal(selectIsListLoading);
  readonly error = this.store.selectSignal(selectListError);
  readonly facets = this.store.selectSignal(selectFacets);
  readonly query = this.store.selectSignal(selectQuery);
  readonly hasFilters = this.store.selectSignal(selectHasActiveFilters);

  readonly statuses = STATUSES;
  readonly priorities = PRIORITIES;
  readonly types = TYPES;
  readonly pageSizes = [10, 25, 50];
  readonly sortOptions = [
    'submittedAt:desc',
    'submittedAt:asc',
    'amount:desc',
    'dueAt:asc',
    'reference:asc',
  ];

  readonly search = new FormControl('', { nonNullable: true });
  readonly filters = new FormGroup({
    type: new FormControl('', { nonNullable: true }),
    priority: new FormControl('', { nonNullable: true }),
    from: new FormControl('', { nonNullable: true }),
    to: new FormControl('', { nonNullable: true }),
  });

  private readonly searchInput$ = new Subject<string>();

  readonly resultsLabel = computed(() => {
    const total = this.total();
    return this.i18n.t('requests.resultsCount', { count: this.format.number(total) });
  });

  readonly facetCount = computed(() => {
    const map = new Map<string, number>();
    for (const facet of this.facets()) map.set(facet.status, facet.count);
    return map;
  });

  constructor() {
    this.loadViews();

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const query = queryFromParams(params);
      this.store.dispatch(RequestsActions.loadList({ query }));
      this.syncControls(query);
    });

    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.patchQuery({ q: value }));

    this.filters.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.patchQuery({
        type: value.type ? [value.type] : [],
        priority: value.priority ? [value.priority as RequestPriority] : [],
        from: value.from || null,
        to: value.to || null,
      });
    });

    this.search.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.searchInput$.next(value.trim());
    });
  }

  /** Every filter change lands in the URL, so a filtered view is a shareable link. */
  patchQuery(patch: Partial<RequestQuery>): void {
    const next = { ...this.query(), ...patch };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: paramsFromQuery(next),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  toggleStatus(status: RequestStatus): void {
    const current = this.query().status;
    const next = current.includes(status)
      ? current.filter((s) => s !== status)
      : [...current, status];
    this.patchQuery({ status: next });
  }

  isStatusActive(status: RequestStatus): boolean {
    return this.query().status.includes(status);
  }

  sortBy(field: SortField): void {
    const [currentField, direction] = this.query().sort.split(':');
    const nextDirection = currentField === field && direction === 'desc' ? 'asc' : 'desc';
    this.patchQuery({ sort: `${field}:${nextDirection}` });
  }

  /** Which chevron to show next to a sortable column. */
  sortIcon(field: SortField): 'chevron-up' | 'chevron-down' | null {
    const state = this.sortState(field);
    if (state === 'ascending') return 'chevron-up';
    if (state === 'descending') return 'chevron-down';
    return null;
  }

  sortState(field: SortField): 'ascending' | 'descending' | 'none' {
    const [currentField, direction] = this.query().sort.split(':');
    if (currentField !== field) return 'none';
    return direction === 'asc' ? 'ascending' : 'descending';
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.query().page) return;
    this.patchQuery({ page });
  }

  setPageSize(value: string): void {
    this.patchQuery({ pageSize: Number(value), page: 1 });
  }

  setSort(value: string): void {
    this.patchQuery({ sort: value });
  }

  toggleMine(): void {
    this.patchQuery({ mine: !this.query().mine });
  }

  clearFilters(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort: this.query().sort },
    });
  }

  retry(): void {
    this.store.dispatch(RequestsActions.loadList({ query: this.query() }));
  }

  title(row: RequestSummary): string {
    return this.i18n.pick(row.titleAr, row.titleEn);
  }

  requester(row: RequestSummary): string {
    return this.i18n.pick(row.requesterNameAr, row.requesterNameEn);
  }

  isOverdue(row: RequestSummary): boolean {
    if (!row.dueAt) return false;
    const open = row.status === 'Submitted' || row.status === 'InReview';
    return open && new Date(row.dueAt).getTime() < Date.now();
  }

  // ---------- bulk decisions ----------
  readonly canDecide = computed(() => this.auth.hasRole('Officer', 'Admin'));

  // ---------- queue triage ----------
  readonly triageBusy = signal(false);
  readonly triage = signal<TriageItem[]>([]);
  readonly triageError = signal('');

  /** Asks for one line per open request. Nothing is reordered or written. */
  triageQueue(): void {
    if (this.triageBusy()) return;
    this.triageBusy.set(true);
    this.triageError.set('');
    this.ai.triage(this.i18n.lang()).subscribe({
      next: (result) => {
        this.triage.set(result.items ?? []);
        this.triageBusy.set(false);
      },
      error: () => {
        this.triageError.set(this.i18n.t('ai.triageError'));
        this.triageBusy.set(false);
      },
    });
  }

  clearTriage(): void {
    this.triage.set([]);
    this.triageError.set('');
  }

  urgencyTone(urgency: string): string {
    return urgency === 'high'
      ? 'var(--color-warning)'
      : urgency === 'low'
        ? 'var(--color-ink-400)'
        : 'var(--color-success)';
  }
  readonly selected = signal<Set<number>>(new Set<number>());
  readonly bulkBusy = signal(false);
  readonly bulkDialog = signal<'approve' | 'reject' | null>(null);
  readonly bulkComment = new FormControl('', { nonNullable: true });
  readonly selectedCount = computed(() => this.selected().size);

  isSelected(id: number): boolean {
    return this.selected().has(id);
  }

  toggleSelected(id: number, checked: boolean): void {
    const next = new Set(this.selected());
    if (checked) next.add(id);
    else next.delete(id);
    this.selected.set(next);
  }

  toggleAll(checked: boolean): void {
    this.selected.set(checked ? new Set(this.rows().map((row) => row.id)) : new Set<number>());
  }

  clearSelection(): void {
    this.selected.set(new Set<number>());
  }

  openBulk(decision: 'approve' | 'reject'): void {
    this.bulkComment.setValue('');
    this.bulkDialog.set(decision);
  }

  closeBulk(): void {
    this.bulkDialog.set(null);
  }

  confirmBulk(): void {
    const decision = this.bulkDialog();
    if (!decision) return;
    const comment = this.bulkComment.value.trim();
    if (decision === 'reject' && !comment) return;

    this.bulkBusy.set(true);
    const ids = [...this.selected()];
    this.viewsApi.bulkDecide(ids, decision, comment).subscribe({
      next: (result: BulkResult) => {
        this.bulkBusy.set(false);
        this.bulkDialog.set(null);
        this.clearSelection();
        this.store.dispatch(RequestsActions.loadList({ query: this.query() }));
        this.toast.success(
          `تم تحديث ${result.applied.length} طلبًا` +
            (result.skipped.length ? ` وتخطي ${result.skipped.length}` : ''),
          `${result.applied.length} requests updated` +
            (result.skipped.length ? `, ${result.skipped.length} skipped` : ''),
        );
      },
      error: () => {
        this.bulkBusy.set(false);
        this.toast.error('تعذر تنفيذ الإجراء الجماعي', 'Could not apply the bulk action');
      },
    });
  }

  // ---------- saved views ----------
  readonly savedViews = signal<SavedView[]>([]);
  readonly savingView = signal(false);
  readonly viewName = new FormControl('', { nonNullable: true });

  /** A cold API can fail the first call after a page load, so a saved view list retries briefly. */
  loadViews(attempt = 0): void {
    this.viewsApi.list().subscribe({
      next: (views) => this.savedViews.set(views),
      error: () => {
        if (attempt < 2) {
          setTimeout(() => this.loadViews(attempt + 1), 1500);
          return;
        }
        this.savedViews.set([]);
      },
    });
  }

  applyView(view: SavedView): void {
    void this.router.navigate(['/requests'], { queryParams: parseQueryString(view.query) });
  }

  startSavingView(): void {
    this.viewName.setValue('');
    this.savingView.set(true);
  }

  cancelSavingView(): void {
    this.savingView.set(false);
  }

  saveView(): void {
    const name = this.viewName.value.trim();
    if (name.length < 2) return;
    const query = this.router.url.split('?')[1] ?? '';
    this.viewsApi.save(name, query).subscribe({
      next: () => {
        this.savingView.set(false);
        this.loadViews();
        this.toast.success('تم حفظ العرض', 'View saved');
      },
      error: () => this.toast.error('تعذر حفظ العرض', 'Could not save the view'),
    });
  }

  deleteView(view: SavedView, event: Event): void {
    event.stopPropagation();
    this.viewsApi.remove(view.id).subscribe({
      next: () => this.savedViews.update((views) => views.filter((v) => v.id !== view.id)),
      error: () => this.toast.error('تعذر حذف العرض', 'Could not delete the view'),
    });
  }

  openRow(row: RequestSummary): void {
    void this.router.navigate(['/requests', row.id]);
  }

  onRowKeydown(event: KeyboardEvent, row: RequestSummary, index: number): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openRow(row);
      return;
    }
    // Arrow keys move focus between rows: a table you can drive without a mouse.
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const rows = document.querySelectorAll<HTMLElement>('[data-row]');
      const nextIndex = event.key === 'ArrowDown' ? index + 1 : index - 1;
      rows[nextIndex]?.focus();
    }
  }

  private syncControls(query: RequestQuery): void {
    if (this.search.value !== query.q) this.search.setValue(query.q, { emitEvent: false });
    this.filters.setValue(
      {
        type: query.type[0] ?? '',
        priority: query.priority[0] ?? '',
        from: query.from ?? '',
        to: query.to ?? '',
      },
      { emitEvent: false },
    );
  }
}

export function queryFromParams(params: { get(key: string): string | null }): RequestQuery {
  const list = (value: string | null): string[] =>
    (value ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

  return {
    ...DEFAULT_QUERY,
    page: Number(params.get('page')) || 1,
    pageSize: Number(params.get('pageSize')) || DEFAULT_QUERY.pageSize,
    sort: params.get('sort') || DEFAULT_QUERY.sort,
    status: list(params.get('status')) as RequestStatus[],
    type: list(params.get('type')),
    priority: list(params.get('priority')) as RequestPriority[],
    q: params.get('q') ?? '',
    from: params.get('from'),
    to: params.get('to'),
    mine: params.get('mine') === 'true',
  };
}

export function paramsFromQuery(
  query: RequestQuery,
): Record<string, string | number | boolean | null> {
  return {
    page: query.page === 1 ? null : query.page,
    pageSize: query.pageSize === DEFAULT_QUERY.pageSize ? null : query.pageSize,
    sort: query.sort === DEFAULT_QUERY.sort ? null : query.sort,
    status: query.status.length ? query.status.join(',') : null,
    type: query.type.length ? query.type.join(',') : null,
    priority: query.priority.length ? query.priority.join(',') : null,
    q: query.q || null,
    from: query.from || null,
    to: query.to || null,
    mine: query.mine ? 'true' : null,
  };
}

/** Turn a stored query string back into router query params. */
export function parseQueryString(query: string): Record<string, string> {
  const params = new URLSearchParams(query);
  const result: Record<string, string> = {};
  params.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}
