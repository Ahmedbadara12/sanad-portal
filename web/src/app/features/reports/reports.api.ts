import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';

export interface CountRow {
  status: string;
  count: number;
}

export interface Report {
  from: string;
  to: string;
  total: number;
  decided: number;
  approved: number;
  rejected: number;
  approvalRate: number;
  avgDecisionHours: number;
  medianDecisionHours: number;
  amount: number;
  byStatus: CountRow[];
  byPriority: CountRow[];
  byType: CountRow[];
  topRequesters: { nameAr: string; nameEn: string; count: number }[];
  dailyVolume: { date: string; submitted: number; decided: number }[];
}

@Injectable({ providedIn: 'root' })
export class ReportsApi {
  private readonly api = inject(ApiClient);

  load(from: string, to: string): Observable<Report> {
    return this.api.get<Report>('/api/reports', { params: { from, to } });
  }

  exportCsv(from: string, to: string): Observable<Blob> {
    return this.api.download(`/api/reports/export.csv?from=${from}&to=${to}`);
  }
}
