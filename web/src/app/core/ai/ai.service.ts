import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { AuthService } from '../auth/auth.service';
import { environment } from '../../../environments/environment';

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

export interface DocumentFinding {
  item: string;
  status: string;
  note: string;
}

export interface DocumentCheck {
  readable: boolean;
  summary: string;
  findings: DocumentFinding[];
  documentTotal: number | null;
  matchesClaimed: boolean | null;
}

export interface TriageItem {
  reference: string;
  reason: string;
  urgency: string;
}

export interface TriageResult {
  items: TriageItem[];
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
export interface AssistStream {
  /** Resolves with the parsed result, or null when the stream ended without a complete object. */
  done: Promise<AssistResult | null>;
  cancel: () => void;
}

/** Pulls the draft out of a JSON object that is still being written, so text can appear early. */
export function draftFromPartial(raw: string): string {
  const match = raw.match(/"draftReply"\s*:\s*"((?:[^"\\]|\\.)*)/);
  if (!match) return '';
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
  }
}

@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthService);
  private readonly base = environment.apiBaseUrl.replace(/\/$/, '');
  private readonly status = signal<AiStatus | null>(null);

  readonly configured = computed(() => this.status()?.configured === true);

  loadStatus(): void {
    if (this.status()) return;
    // Free hosting cold-starts: one failed probe must not hide the assistant for the whole visit.
    const probe = (attempt: number) =>
      this.api.get<AiStatus>('/api/ai/status').subscribe({
        next: (status) => this.status.set(status),
        error: () => {
          if (attempt < 2) setTimeout(() => probe(attempt + 1), 1500);
          else this.status.set({ configured: false, model: null });
        },
      });
    probe(1);
  }

  assist(requestId: number, language: string): Observable<AssistResult> {
    return this.api.post<AssistResult>('/api/ai/assist', { requestId, language });
  }

  /**
   * The same draft, streamed. The panel can show text as it arrives and stop the call, which
   * also cancels the upstream request instead of leaving it running in the background.
   */
  assistStream(
    requestId: number,
    language: string,
    onDraft: (draft: string) => void,
  ): AssistStream {
    const controller = new AbortController();
    const token = this.auth.accessToken();

    const done = (async (): Promise<AssistResult | null> => {
      const response = await fetch(`${this.base}/api/ai/assist/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ requestId, language }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) throw new Error(`assist_stream_${response.status}`);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let raw = '';
      const parse = (): AssistResult | null => {
        try {
          const start = raw.indexOf('{');
          const end = raw.lastIndexOf('}');
          if (start < 0 || end <= start) return null;
          const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<AssistResult>;
          if (!parsed.draftReply) return null;
          return {
            draftReply: parsed.draftReply,
            suggestedType: parsed.suggestedType ?? '',
            suggestedPriority: parsed.suggestedPriority ?? '',
            reason: parsed.reason ?? '',
            missingDocuments: parsed.missingDocuments ?? [],
          };
        } catch {
          return null;
        }
      };

      for (;;) {
        const { value, done: finished } = await reader.read();
        if (finished) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';
        for (const frame of frames) {
          const line = frame.split('\n').find((row) => row.startsWith('data:'));
          if (!line) continue;
          let payload: { delta?: string; done?: boolean; error?: string };
          try {
            payload = JSON.parse(line.slice(5).trim()) as typeof payload;
          } catch {
            continue;
          }
          if (payload.error) throw new Error(payload.error);
          if (payload.delta) {
            raw += payload.delta;
            onDraft(draftFromPartial(raw));
          }
          if (payload.done) return parse();
        }
      }
      return parse();
    })();

    return { done, cancel: () => controller.abort() };
  }

  /** One line per open request. Read-only: it reorders nothing and writes nothing. */
  triage(language: string): Observable<TriageResult> {
    return this.api.post<TriageResult>('/api/ai/triage', { language });
  }

  /** One attachment, read by the model because an officer asked for it on this request. */
  checkDocument(
    requestId: number,
    attachmentId: number,
    language: string,
  ): Observable<DocumentCheck> {
    return this.api.post<DocumentCheck>('/api/ai/check-documents', {
      requestId,
      attachmentId,
      language,
    });
  }

  ask(from: string, to: string, question: string, language: string): Observable<ReportsAnswer> {
    return this.api
      .post<ReportsAnswer>('/api/ai/reports-qa', { from, to, question, language })
      .pipe(tap(() => undefined));
  }
}
