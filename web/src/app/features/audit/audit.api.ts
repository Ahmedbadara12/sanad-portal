import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';

export interface AuditRow {
  id: number;
  at: string;
  type: string;
  reference: string;
  requestId: number;
  titleAr: string;
  titleEn: string;
  actorAr: string;
  actorEn: string;
  noteAr: string | null;
  noteEn: string | null;
}

export interface AuditPage {
  items: AuditRow[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  byType: { status: string; count: number }[];
}

export interface AuditQuery {
  type?: string;
  actor?: string;
  from?: string;
  to?: string;
  page?: number;
}

@Injectable({ providedIn: 'root' })
export class AuditApi {
  private readonly api = inject(ApiClient);

  list(query: AuditQuery): Observable<AuditPage> {
    return this.api.get<AuditPage>('/api/audit', { params: this.params(query) });
  }

  /** The same filters as the table, handed to the browser as a file download. */
  exportCsv(query: AuditQuery): Observable<Blob> {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(this.params(query))) {
      if (value !== '' && value !== undefined && value !== null) search.set(key, String(value));
    }
    return this.api.download(`/api/audit/export.csv?${search.toString()}`);
  }

  private params(query: AuditQuery): Record<string, string | number> {
    return {
      type: query.type ?? '',
      actor: query.actor ?? '',
      from: query.from ?? '',
      to: query.to ?? '',
      page: query.page ?? 1,
      pageSize: 25,
    };
  }
}
