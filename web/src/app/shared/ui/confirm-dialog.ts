import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';

export interface ConfirmDialogData {
  titleKey: string;
  bodyKey: string;
  confirmKey: string;
  cancelKey?: string;
  tone?: 'primary' | 'danger';
  params?: Record<string, unknown>;
}

/** One dialog for every "are you sure": unsaved wizard data, cancel request, decisions. */
@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ data.titleKey | translate: data.params ?? {} }}</h2>
    <mat-dialog-content>
      <p>{{ data.bodyKey | translate: data.params ?? {} }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button type="button" class="btn btn-ghost" (click)="close(false)">
        {{ (data.cancelKey ?? 'common.cancel') | translate }}
      </button>
      <button
        type="button"
        class="btn"
        [class.btn-danger]="data.tone === 'danger'"
        [class.btn-primary]="data.tone !== 'danger'"
        (click)="close(true)"
      >
        {{ data.confirmKey | translate }}
      </button>
    </mat-dialog-actions>
  `,
})
export class ConfirmDialog {
  readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ConfirmDialog, boolean>);

  close(result: boolean): void {
    this.ref.close(result);
  }
}
