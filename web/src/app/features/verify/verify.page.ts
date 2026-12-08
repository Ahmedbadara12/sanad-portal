import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { environment } from '../../../environments/environment';

interface Verification {
  reference: string;
  decision: 'approved' | 'rejected';
  decidedAt: string;
}

/**
 * Public verification page: anyone holding a letter can check its reference and see the decision
 * and its date. It asks the API for those three fields only, and it never signs in.
 */
@Component({
  selector: 'app-verify-page',
  imports: [FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './verify.page.html',
  styles: [
    `
      .verify {
        min-height: 100dvh;
        display: grid;
        place-items: center;
        padding: 24px 16px;
        background: var(--surface-2, #f6f7f8);
      }
      .card {
        width: min(560px, 100%);
        background: #fff;
        border: 1px solid var(--border, #e3e6e8);
        border-radius: 16px;
        padding: 28px;
        box-shadow: 0 10px 30px rgb(15 23 42 / 6%);
      }
      .head {
        display: flex;
        gap: 12px;
        align-items: flex-start;
        margin-block-end: 20px;
      }
      h1 {
        font-size: 1.25rem;
        margin: 0 0 6px;
      }
      .sub {
        margin: 0;
        color: var(--text-muted, #5b6670);
        font-size: 0.9rem;
        line-height: 1.7;
      }
      .row {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .input {
        flex: 1 1 220px;
        padding: 10px 12px;
        border: 1px solid var(--border, #d5dade);
        border-radius: 10px;
        font: inherit;
      }
      .btn {
        padding: 10px 18px;
        border-radius: 10px;
        border: 0;
        background: var(--accent, #0f766e);
        color: #fff;
        font: inherit;
        cursor: pointer;
      }
      .btn[disabled] {
        opacity: 0.6;
        cursor: progress;
      }
      .result,
      .empty {
        margin-block-start: 20px;
        padding: 16px;
        border-radius: 12px;
        background: var(--surface-2, #f6f7f8);
      }
      .ref {
        margin: 0;
        font-weight: 700;
        letter-spacing: 0.02em;
      }
      .decision {
        margin: 6px 0 0;
        font-weight: 700;
      }
      .decision.approved {
        color: #0f7a3d;
      }
      .decision.rejected {
        color: #b42318;
      }
      .date {
        margin: 6px 0 0;
        color: var(--text-muted, #5b6670);
      }
      .note {
        margin: 10px 0 0;
        font-size: 0.85rem;
        color: var(--text-muted, #5b6670);
      }
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    `,
  ],
})
export class VerifyPage {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly base = environment.apiBaseUrl.replace(/\/$/, '');

  readonly reference = signal(this.route.snapshot.queryParamMap.get('ref') ?? '');
  readonly state = signal<'idle' | 'loading' | 'found' | 'missing' | 'error'>('idle');
  readonly result = signal<Verification | null>(null);
  readonly approved = computed(() => this.result()?.decision === 'approved');

  constructor() {
    if (this.reference()) this.check();
  }

  check(): void {
    const reference = this.reference().trim();
    if (!reference) return;
    this.state.set('loading');
    this.result.set(null);
    this.http
      .get<Verification>(`${this.base}/api/verify/${encodeURIComponent(reference)}`)
      .subscribe({
        next: (value) => {
          this.result.set(value);
          this.state.set('found');
        },
        error: (error) => this.state.set(error?.status === 404 ? 'missing' : 'error'),
      });
  }
}
