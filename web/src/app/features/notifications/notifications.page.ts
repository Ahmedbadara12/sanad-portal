import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError } from '../../core/api/api-error';
import { FormatService } from '../../core/format/format.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/toast/toast.service';
import { AppNotification, NotificationsApi } from './notifications.api';
import { SanadIcon } from '../../shared/ui/icon';

type Filter = 'all' | 'unread';

/**
 * The notification centre. Every row is derived from a request event, so opening the centre
 * never disagrees with the audit trail; only read state lives here.
 */
@Component({
  selector: 'app-notifications-page',
  imports: [RouterLink, TranslatePipe, SanadIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notifications.page.html',
})
export class NotificationsPage {
  private readonly api = inject(NotificationsApi);
  private readonly toast = inject(ToastService);
  readonly i18n = inject(I18nService);
  readonly format = inject(FormatService);

  readonly items = signal<AppNotification[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<ApiError | null>(null);
  readonly filter = signal<Filter>('all');
  readonly page = signal(1);
  readonly totalPages = signal(0);
  readonly total = signal(0);
  readonly busyKey = signal<string | null>(null);

  /** Global unread total, the same number the shell badge shows. */
  readonly unreadTotal = this.api.unread;
  readonly unreadCount = computed(() => this.items().filter((n) => n.unread).length);
  readonly filteredEmpty = computed(
    () => !this.loading() && this.items().length === 0 && this.filter() === 'unread',
  );

  constructor() {
    this.load();
  }

  load(page = 1): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.list(this.filter() === 'unread', page, 20).subscribe({
      next: (result) => {
        this.items.set(page === 1 ? result.items : [...this.items(), ...result.items]);
        this.page.set(result.page);
        this.totalPages.set(result.totalPages);
        this.total.set(result.total);
        this.loading.set(false);
        // The badge counts every unread row, not just the rows on this page.
        this.api.count().subscribe({ next: () => undefined, error: () => undefined });
      },
      error: (error: ApiError) => {
        this.loadError.set(error);
        this.loading.set(false);
      },
    });
  }

  setFilter(filter: Filter): void {
    if (this.filter() === filter) return;
    this.filter.set(filter);
    this.load(1);
  }

  toggleRead(item: AppNotification): void {
    this.busyKey.set(item.key);
    const request$ = item.unread ? this.api.markRead([item.key]) : this.api.markUnread([item.key]);
    request$.subscribe({
      next: () => {
        this.items.update((rows) =>
          rows
            .map((row) => (row.key === item.key ? { ...row, unread: !row.unread } : row))
            .filter((row) => !(this.filter() === 'unread' && !row.unread)),
        );
        this.busyKey.set(null);
      },
      error: (error: ApiError) => {
        this.busyKey.set(null);
        this.toast.error('تعذر تحديث حالة الإشعار', 'Could not update the notification');
      },
    });
  }

  markAllRead(): void {
    if (this.unreadTotal() === 0) return;
    const previous = this.items();
    this.items.update((rows) => rows.map((row) => ({ ...row, unread: false })));
    this.api.markAllRead().subscribe({
      next: () =>
        this.toast.success('تم تعليم كل الإشعارات كمقروءة', 'All notifications marked as read'),
      error: () => {
        this.items.set(previous);
        this.toast.error('تعذر تحديث الإشعارات', 'Could not update the notifications');
      },
    });
  }

  title(item: AppNotification): string {
    return this.i18n.lang() === 'ar' ? item.titleAr : item.titleEn;
  }

  actor(item: AppNotification): string {
    return this.i18n.lang() === 'ar' ? item.actorNameAr : item.actorNameEn;
  }

  note(item: AppNotification): string {
    return (this.i18n.lang() === 'ar' ? item.noteAr : item.noteEn) ?? '';
  }

  message(error: ApiError | null): string {
    if (!error) return '';
    return this.i18n.lang() === 'ar' ? error.messageAr : error.messageEn;
  }

  icon(type: string): string {
    switch (type) {
      case 'approved':
        return 'check';
      case 'rejected':
        return 'x';
      case 'in_review':
        return 'eye';
      default:
        return 'inbox';
    }
  }
}
