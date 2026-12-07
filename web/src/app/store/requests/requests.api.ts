import { HttpEvent } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import {
  Attachment,
  DashboardSummary,
  PagedRequests,
  RequestDetail,
  RequestQuery,
  RequestTypeMeta,
  StatusCount,
  ThroughputPoint,
} from './models';

/** Thin, typed wrapper over the REST contract. No state, no side effects. */
@Injectable({ providedIn: 'root' })
export class RequestsApi {
  private readonly api = inject(ApiClient);

  list(query: RequestQuery): Observable<PagedRequests> {
    return this.api.get<PagedRequests>('/api/requests', { params: queryToParams(query) });
  }

  facets(query: RequestQuery): Observable<StatusCount[]> {
    return this.api.get<StatusCount[]>('/api/requests/facets', {
      params: {
        type: query.type.join(','),
        priority: query.priority.join(','),
        q: query.q,
        from: query.from,
        to: query.to,
        mine: query.mine,
      },
    });
  }

  detail(id: number): Observable<RequestDetail> {
    return this.api.get<RequestDetail>('/api/requests/' + id);
  }

  decide(id: number, decision: 'approve' | 'reject', comment: string): Observable<RequestDetail> {
    return this.api.post<RequestDetail>('/api/requests/' + id + '/decision', { decision, comment });
  }

  create(payload: unknown): Observable<RequestDetail> {
    return this.api.post<RequestDetail>('/api/requests', payload);
  }

  submit(id: number): Observable<RequestDetail> {
    return this.api.post<RequestDetail>('/api/requests/' + id + '/submit', {});
  }

  cancel(id: number): Observable<RequestDetail> {
    return this.api.post<RequestDetail>('/api/requests/' + id + '/cancel', {});
  }

  upload(requestId: number, file: File): Observable<HttpEvent<Attachment>> {
    return this.api.upload<Attachment>('/api/requests/' + requestId + '/attachments', file);
  }

  types(): Observable<RequestTypeMeta[]> {
    return this.api.get<RequestTypeMeta[]>('/api/meta/request-types');
  }

  summary(): Observable<DashboardSummary> {
    return this.api.get<DashboardSummary>('/api/dashboard/summary');
  }

  throughput(days = 14): Observable<ThroughputPoint[]> {
    return this.api.get<ThroughputPoint[]>('/api/dashboard/throughput', { params: { days } });
  }
}

export function queryToParams(query: RequestQuery): Record<string, string | number | boolean> {
  return {
    page: query.page,
    pageSize: query.pageSize,
    sort: query.sort,
    status: query.status.join(','),
    type: query.type.join(','),
    priority: query.priority.join(','),
    q: query.q,
    from: query.from ?? '',
    to: query.to ?? '',
    mine: query.mine,
  };
}
