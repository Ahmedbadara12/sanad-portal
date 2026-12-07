import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';

export interface DecisionDialogData {
  decision: 'approve' | 'reject';
  reference: string;
}

export interface DecisionDialogResult {
  decision: 'approve' | 'reject';
  comment: string;
}

@Component({
  selector: 'app-decision-dialog',
  imports: [MatDialogModule, FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>
      {{ (data.decision === 'approve' ? 'detail.approveTitle' : 'detail.rejectTitle') | translate }}
    </h2>
    <mat-dialog-content>
      <p class="ref num">{{ data.reference }}</p>
      <p class="body">
        {{ (data.decision === 'approve' ? 'detail.approveBody' : 'detail.rejectBody') | translate }}
      </p>

      <label class="field-label" for="decision-comment">{{
        'detail.decisionComment' | translate
      }}</label>
      <textarea
        id="decision-comment"
        [(ngModel)]="comment"
        rows="3"
        [attr.aria-describedby]="'decision-hint'"
        [attr.aria-invalid]="data.decision === 'reject' && !comment().trim()"
      ></textarea>
      <p class="field-hint" id="decision-hint">{{ 'detail.decisionCommentHint' | translate }}</p>
      @if (data.decision === 'reject' && !comment().trim()) {
        <p class="field-error" role="alert">{{ 'wizard.required' | translate }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button type="button" class="btn btn-ghost" (click)="cancel()">
        {{ 'common.cancel' | translate }}
      </button>
      <button
        type="button"
        class="btn"
        [class.btn-primary]="data.decision === 'approve'"
        [class.btn-danger]="data.decision === 'reject'"
        [disabled]="data.decision === 'reject' && !comment().trim()"
        (click)="confirm()"
      >
        {{ (data.decision === 'approve' ? 'detail.approve' : 'detail.reject') | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .ref {
        font-weight: 700;
        color: var(--ink-600);
        margin-block-end: 6px;
      }
      .body {
        color: var(--ink-500);
        font-size: 13.5px;
        margin-block-end: 16px;
      }
      .field-label {
        display: block;
        font-size: 13px;
        font-weight: 600;
        margin-block-end: 6px;
      }
      textarea {
        width: 100%;
      }
    `,
  ],
})
export class DecisionDialog {
  readonly data = inject<DecisionDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<DecisionDialog, DecisionDialogResult | null>);
  readonly comment = signal('');

  confirm(): void {
    this.ref.close({ decision: this.data.decision, comment: this.comment().trim() });
  }

  cancel(): void {
    this.ref.close(null);
  }
}
