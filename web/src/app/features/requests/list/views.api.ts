import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';

export interface SavedView {
  id: number;
  name: string;
  query: string;
  createdAt: string;
}

export interface BulkResult {
  applied: number[];
  skipped: { id: number; reason: string }[];
}

@Injectable({ providedIn: 'root' })
export class ViewsApi {
  private readonly api = inject(ApiClient);

  list(): Observable<SavedView[]> {
    return this.api.get<SavedView[]>('/api/views');
  }

  save(name: string, query: string): Observable<SavedView> {
    return this.api.post<SavedView>('/api/views', { name, query });
  }

  remove(id: number): Observable<void> {
    return this.api.delete<void>(`/api/views/${id}`);
  }

  bulkDecide(
    ids: number[],
    decision: 'approve' | 'reject',
    comment: string,
  ): Observable<BulkResult> {
    return this.api.post<BulkResult>('/api/requests/bulk-decide', { ids, decision, comment });
  }
}
