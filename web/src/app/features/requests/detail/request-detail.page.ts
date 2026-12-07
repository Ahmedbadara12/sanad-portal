import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { MatDialog } from '@angular/material/dialog';
import { Store } from '@ngrx/store';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../core/auth/auth.service';
import { FormatService } from '../../../core/format/format.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { RequestsActions } from '../../../store/requests/requests.actions';
import { Attachment, RequestDetail, TimelineEvent } from '../../../store/requests/models';
import {
  selectDecidingId,
  selectDetail,
  selectDetailError,
  selectDetailStatus,
  selectUploadProgress,
} from '../../../store/requests/requests.selectors';
import { PriorityBadge, StatusBadge } from '../../../shared/ui/status-badge';
import { DecisionDialog, DecisionDialogResult } from './decision-dialog';

@Component({
  selector: 'app-request-detail-page',
  imports: [TranslatePipe, StatusBadge, PriorityBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './request-detail.page.html',
  styleUrl: './request-detail.page.scss',
})
export class RequestDetailPage {
  private readonly store = inject(Store);
  private readonly dialog = inject(MatDialog);
  private readonly api = inject(ApiClient);
  readonly format = inject(FormatService);
  readonly i18n = inject(I18nService);
  readonly auth = inject(AuthService);

  /** Bound from the route parameter by withComponentInputBinding(). */
  readonly id = input.required<string>();

  readonly detail = this.store.selectSignal(selectDetail);
  readonly status = this.store.selectSignal(selectDetailStatus);
  readonly error = this.store.selectSignal(selectDetailError);
  readonly decidingId = this.store.selectSignal(selectDecidingId);
  readonly uploadProgress = this.store.selectSignal(selectUploadProgress);

  readonly uploadError = signal<string | null>(null);

  readonly canDecide = computed(() => {
    const detail = this.detail();
    return (
      this.auth.isOfficer() &&
      !!detail &&
      (detail.status === 'Submitted' || detail.status === 'InReview') &&
      this.decidingId() === null
    );
  });

  readonly canCancel = computed(() => {
    const detail = this.detail();
    if (!detail || !this.auth.user()) return false;
    const isOwner = detail.requesterNameAr === this.auth.user()!.fullNameAr;
    const open =
      detail.status === 'Submitted' || detail.status === 'InReview' || detail.status === 'Draft';
    return isOwner && open;
  });

  readonly itemsTotal = computed(() =>
    (this.detail()?.items ?? []).reduce((sum, item) => sum + item.quantity * item.unitPrice, 0),
  );

  constructor() {
    effect(() => {
      const id = Number(this.id());
      if (Number.isFinite(id) && id > 0) this.store.dispatch(RequestsActions.loadDetail({ id }));
    });
  }

  title(detail: RequestDetail): string {
    return this.i18n.pick(detail.titleAr, detail.titleEn);
  }

  description(detail: RequestDetail): string {
    return this.i18n.pick(detail.descriptionAr, detail.descriptionEn);
  }

  actor(event: TimelineEvent): string {
    return this.i18n.pick(event.actorNameAr, event.actorNameEn);
  }

  note(event: TimelineEvent): string {
    return this.i18n.pick(event.noteAr ?? '', event.noteEn ?? '');
  }

  isBusy(): boolean {
    return this.decidingId() !== null;
  }

  async decide(decision: 'approve' | 'reject'): Promise<void> {
    const detail = this.detail();
    if (!detail) return;

    const result = await firstValueFrom(
      this.dialog
        .open<DecisionDialog, unknown, DecisionDialogResult | null>(DecisionDialog, {
          data: { decision, reference: detail.reference },
          width: '440px',
          autoFocus: 'first-tabbable',
          restoreFocus: true,
        })
        .afterClosed(),
    );

    if (!result) return;

    this.store.dispatch(
      RequestsActions.decide({
        id: detail.id,
        decision: result.decision,
        comment: result.comment,
        previousStatus: detail.status,
      }),
    );
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const detail = this.detail();
    if (!file || !detail) return;

    if (file.size > 5 * 1024 * 1024) {
      this.uploadError.set(this.i18n.t('detail.uploadHint'));
      input.value = '';
      return;
    }

    this.uploadError.set(null);
    this.store.dispatch(RequestsActions.uploadAttachment({ requestId: detail.id, file }));
    input.value = '';
  }

  retry(): void {
    this.store.dispatch(RequestsActions.loadDetail({ id: Number(this.id()) }));
  }

  /** Files sit behind the same bearer token as the API, so they are fetched and opened as a blob. */
  download(attachment: Attachment): void {
    this.api.download(`/api/attachments/${attachment.id}`).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.fileName;
        link.click();
        URL.revokeObjectURL(url);
      },
    });
  }
}
