import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';

export interface AppNotification {
  key: string;
  requestId: number;
  reference: string;
  titleAr: string;
  titleEn: string;
  type: string;
  actorNameAr: string;
  actorNameEn: string;
  noteAr: string | null;
  noteEn: string | null;
  at: string;
  unread: boolean;
}

export interface NotificationPage {
  items: AppNotification[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

@Injectable({ providedIn: 'root' })
export class NotificationsApi {
  private readonly api = inject(ApiClient);

  /** The shell badge and the page share this, so marking a row read updates both. */
  readonly unread = signal(0);

  list(unreadOnly: boolean, page = 1, pageSize = 20): Observable<NotificationPage> {
    return this.api.get<NotificationPage>('/api/notifications', {
      params: { unreadOnly, page, pageSize },
    });
  }

  count(): Observable<{ unread: number; total: number }> {
    return this.api
      .get<{ unread: number; total: number }>('/api/notifications/count')
      .pipe(tap((result) => this.unread.set(result.unread)));
  }

  markRead(keys: string[]): Observable<void> {
    return this.api
      .post<void>('/api/notifications/read', { keys })
      .pipe(tap(() => this.bump(-keys.length)));
  }

  markAllRead(): Observable<void> {
    return this.api.post<void>('/api/notifications/read', {}).pipe(tap(() => this.unread.set(0)));
  }

  markUnread(keys: string[]): Observable<void> {
    return this.api
      .post<void>('/api/notifications/unread', { keys })
      .pipe(tap(() => this.bump(keys.length)));
  }

  private bump(delta: number): void {
    this.unread.update((current) => Math.max(0, current + delta));
  }
}
