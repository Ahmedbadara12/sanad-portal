import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RequestPriority, RequestStatus } from '../../store/requests/models';

/** Colour is never the only signal: the badge always carries its label. */
@Component({
  selector: 'app-status-badge',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="badge" [class]="'badge badge-' + tone()" [attr.data-status]="status()">
      <span class="badge-dot" aria-hidden="true"></span>
      {{ 'status.' + status() | translate }}
    </span>
  `,
  styles: [
    `
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 10px 3px 8px;
        border-radius: 999px;
        font-size: 12.5px;
        font-weight: 600;
        white-space: nowrap;
        border: 1px solid transparent;
      }
      .badge-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
      }
      .badge-submitted {
        color: #175cd3;
        background: #eff6ff;
        border-color: #d3e4fd;
      }
      .badge-inreview {
        color: #7a4bd4;
        background: #f5f0ff;
        border-color: #e5d9ff;
      }
      .badge-approved {
        color: #067647;
        background: #ecfdf3;
        border-color: #c9f0da;
      }
      .badge-rejected {
        color: #b42318;
        background: #fef3f2;
        border-color: #fbd9d5;
      }
      .badge-cancelled {
        color: #5b6472;
        background: #f4f5f7;
        border-color: #e4e7ec;
      }
      .badge-draft {
        color: #8a6100;
        background: #fffaeb;
        border-color: #fde9b8;
      }
    `,
  ],
})
export class StatusBadge {
  readonly status = input.required<RequestStatus>();
  readonly tone = computed(() => this.status().toLowerCase());
}

@Component({
  selector: 'app-priority-badge',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="priority" [class]="'priority priority-' + priority().toLowerCase()">
      @if (priority() === 'Urgent' || priority() === 'High') {
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 1 11 10H1z" fill="currentColor" />
        </svg>
      }
      {{ 'priority.' + priority() | translate }}
    </span>
  `,
  styles: [
    `
      .priority {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 12.5px;
        font-weight: 600;
        color: var(--ink-600);
      }
      .priority-high {
        color: #b54708;
      }
      .priority-urgent {
        color: #b42318;
      }
      .priority-low {
        color: var(--ink-400);
      }
    `,
  ],
})
export class PriorityBadge {
  readonly priority = input.required<RequestPriority>();
}
