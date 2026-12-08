import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { ApiClient } from '../api/api-client';

export interface AiStatus {
  configured: boolean;
  model: string | null;
}

export interface AssistResult {
  draftReply: string;
  suggestedType: string;
  suggestedPriority: string;
  reason: string;
  missingDocuments: string[];
}

export interface ReportsAnswer {
  answer: string;
  window: string;
  figures: string[];
}

/**
 * The assistant, as the browser sees it: one status probe and two calls. The key lives only on
 * the API, so when the server reports it is not configured the controls simply stay out of the
 * page instead of failing.
 */
@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly api = inject(ApiClient);
  private readonly status = signal<AiStatus | null>(null);

  readonly configured = computed(() => this.status()?.configured === true);

  loadStatus(): void {
    if (this.status()) return;
    this.api.get<AiStatus>('/api/ai/status').subscribe({
      next: (status) => this.status.set(status),
      error: () => this.status.set({ configured: false, model: null }),
    });
  }

  assist(requestId: number, language: string): Observable<AssistResult> {
    return this.api.post<AssistResult>('/api/ai/assist', { requestId, language });
  }

  ask(from: string, to: string, question: string, language: string): Observable<ReportsAnswer> {
    return this.api
      .post<ReportsAnswer>('/api/ai/reports-qa', { from, to, question, language })
      .pipe(tap(() => undefined));
  }
}
