import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/toast/toast.service';
import { UserCounts, UserRole, UsersApi, UsersPage as UsersPageResult, UserRow } from './users.api';
import { SanadIcon } from '../../shared/ui/icon';
import { FormatService } from '../../core/format/format.service';

const EMPTY_COUNTS: UserCounts = { total: 0, active: 0, requesters: 0, officers: 0, admins: 0 };

/**
 * Who is in this organisation and what they may do. The roster is server-paged and filtered from
 * the URL, so a link to "the officers" is a link someone can share.
 */
@Component({
  selector: 'app-users-page',
  imports: [ReactiveFormsModule, TranslatePipe, SanadIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './users.page.html',
})
export class UsersPage {
  private readonly api = inject(UsersApi);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly i18n = inject(I18nService);
  readonly format = inject(FormatService);

  readonly search = new FormControl('', { nonNullable: true });
  readonly rows = signal<UserRow[]>([]);
  readonly counts = signal<UserCounts>(EMPTY_COUNTS);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly totalPages = signal(0);
  readonly roleFilter = signal('');
  readonly statusFilter = signal('');
  readonly sort = signal('name');
  readonly dir = signal<'asc' | 'desc'>('asc');
  readonly loading = signal(true);
  readonly loadError = signal<ApiError | null>(null);
  readonly busyId = signal<number | null>(null);

  readonly viewerRole = signal<UserRole>('Requester');
  readonly canEdit = computed(() => this.viewerRole() === 'Admin');
  readonly myId = computed(() => this.auth.user()?.id ?? 0);
  readonly filtered = computed(() =>
    Boolean(this.search.value || this.roleFilter() || this.statusFilter()),
  );
  readonly roles: UserRole[] = ['Requester', 'Officer', 'Admin'];

  constructor() {
    this.search.valueChanges
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => this.apply({ search: value || null, page: 1 }));

    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const search = params.get('search') ?? '';
      if (search !== this.search.value) this.search.setValue(search, { emitEvent: false });
      this.roleFilter.set(params.get('role') ?? '');
      this.statusFilter.set(params.get('status') ?? '');
      this.sort.set(params.get('sort') ?? 'name');
      this.dir.set(params.get('dir') === 'desc' ? 'desc' : 'asc');
      this.load(Number(params.get('page') ?? 1));
    });
  }

  name(row: UserRow): string {
    return this.i18n.lang() === 'ar'
      ? row.fullNameAr || row.fullNameEn
      : row.fullNameEn || row.fullNameAr;
  }

  initials(row: UserRow): string {
    return this.name(row)
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join('');
  }

  isMe(row: UserRow): boolean {
    return row.id === this.myId();
  }

  setRoleFilter(role: string): void {
    this.apply({ role: role || null, page: 1 });
  }

  setStatusFilter(status: string): void {
    this.apply({ status: status || null, page: 1 });
  }

  toggleSort(): void {
    this.apply({ dir: this.dir() === 'asc' ? 'desc' : 'asc' });
  }

  goToPage(page: number): void {
    if (page < 1 || (this.totalPages() && page > this.totalPages())) return;
    this.apply({ page });
  }

  clearFilters(): void {
    this.apply({ search: null, role: null, status: null, page: 1 });
  }

  changeRole(row: UserRow, role: string): void {
    if (!this.canEdit() || row.role === role) return;
    const previous = this.rows();
    this.busyId.set(row.id);
    this.rows.update((rows) =>
      rows.map((r) => (r.id === row.id ? { ...r, role: role as UserRole } : r)),
    );
    this.api.setRole(row.id, role as UserRole).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.rows.update((rows) => rows.map((r) => (r.id === updated.id ? updated : r)));
        this.toast.success('تم تحديث الدور', 'Role updated');
        this.load(this.page(), { quiet: true });
      },
      error: (error: ApiError) => {
        this.busyId.set(null);
        this.rows.set(previous);
        this.toast.error(
          this.i18n.lang() === 'ar' ? error.messageAr : error.messageEn,
          'Could not update the role',
        );
      },
    });
  }

  toggleStatus(row: UserRow): void {
    if (!this.canEdit() || this.isMe(row)) return;
    const previous = this.rows();
    const next = !row.isActive;
    this.busyId.set(row.id);
    this.rows.update((rows) => rows.map((r) => (r.id === row.id ? { ...r, isActive: next } : r)));
    this.api.setStatus(row.id, next).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.rows.update((rows) => rows.map((r) => (r.id === updated.id ? updated : r)));
        this.toast.success(
          next ? 'تم تنشيط الحساب' : 'تم تعطيل الحساب',
          next ? 'Account activated' : 'Account deactivated',
        );
        this.load(this.page(), { quiet: true });
      },
      error: (error: ApiError) => {
        this.busyId.set(null);
        this.rows.set(previous);
        this.toast.error(
          this.i18n.lang() === 'ar' ? error.messageAr : error.messageEn,
          'Could not update the account',
        );
      },
    });
  }

  message(error: ApiError | null): string {
    if (!error) return '';
    return this.i18n.lang() === 'ar' ? error.messageAr : error.messageEn;
  }

  private apply(changes: Record<string, string | number | null>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: changes,
      queryParamsHandling: 'merge',
    });
  }

  private load(page: number, options: { quiet?: boolean } = {}): void {
    if (!options.quiet) {
      this.loading.set(true);
      this.loadError.set(null);
    }
    this.api
      .list({
        search: this.search.value,
        role: this.roleFilter(),
        status: this.statusFilter(),
        sort: this.sort(),
        dir: this.dir(),
        page,
      })
      .subscribe({
        next: (result: UsersPageResult) => {
          this.rows.set(result.items);
          this.counts.set(result.counts);
          this.total.set(result.total);
          this.page.set(result.page);
          this.totalPages.set(result.totalPages);
          this.viewerRole.set(result.viewerRole);
          this.loading.set(false);
        },
        error: (error: ApiError) => {
          this.loadError.set(error);
          this.loading.set(false);
        },
      });
  }
}
