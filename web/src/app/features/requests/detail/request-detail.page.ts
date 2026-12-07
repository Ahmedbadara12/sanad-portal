import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { MatDialog } from '@angular/material/dialog';
import { Store } from '@ngrx/store';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../core/auth/auth.service';
import { FormatService } from '../../../core/format/format.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ToastService } from '../../../core/toast/toast.service';
import { RequestsActions } from '../../../store/requests/requests.actions';
import { Attachment, RequestDetail, TimelineEvent } from '../../../store/requests/models';
import { RequestComment } from './request-comment';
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
  imports: [TranslatePipe, StatusBadge, PriorityBadge, ReactiveFormsModule],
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

  private readonly toast = inject(ToastService);

  // ---------- threaded comments ----------
  readonly comments = signal<RequestComment[]>([]);
  readonly commentsStatus = signal<'loading' | 'ready' | 'error'>('loading');
  readonly posting = signal(false);
  readonly replyTo = signal<number | null>(null);
  readonly newComment = new FormControl('', { nonNullable: true });
  readonly replyBody = new FormControl('', { nonNullable: true });

  readonly roots = computed(() => this.comments().filter((comment) => comment.parentId === null));

  repliesOf(parentId: number): RequestComment[] {
    return this.comments().filter((comment) => comment.parentId === parentId);
  }

  authorName(comment: RequestComment): string {
    return this.i18n.pick(comment.authorNameAr, comment.authorNameEn);
  }

  loadComments(): void {
    const id = Number(this.id());
    if (!id) return;
    this.commentsStatus.set(this.comments().length ? 'ready' : 'loading');
    this.api.get<RequestComment[]>(`/api/requests/${id}/comments`).subscribe({
      next: (rows) => {
        this.comments.set(rows);
        this.commentsStatus.set('ready');
      },
      error: () => this.commentsStatus.set('error'),
    });
  }

  postComment(): void {
    this.sendComment(this.newComment, null);
  }

  postReply(parentId: number): void {
    this.sendComment(this.replyBody, parentId, () => {
      this.replyTo.set(null);
      this.replyBody.setValue('');
    });
  }

  startReply(commentId: number): void {
    this.replyTo.set(this.replyTo() === commentId ? null : commentId);
    this.replyBody.setValue('');
  }

  cancelReply(): void {
    this.replyTo.set(null);
    this.replyBody.setValue('');
  }

  deleteComment(commentId: number): void {
    this.api.delete<void>(`/api/comments/${commentId}`).subscribe({
      next: () => {
        this.comments.update((rows) =>
          rows
            .filter((row) => row.id !== commentId)
            .map((row) => (row.parentId === commentId ? { ...row, parentId: null } : row)),
        );
      },
      error: () => this.toast.error('تعذر حذف التعليق', 'Could not delete the comment'),
    });
  }

  private sendComment(
    control: FormControl<string>,
    parentId: number | null,
    done?: () => void,
  ): void {
    const body = control.value.trim();
    if (!body || this.posting()) return;
    const id = Number(this.id());
    this.posting.set(true);
    this.api.post<RequestComment>(`/api/requests/${id}/comments`, { body, parentId }).subscribe({
      next: (comment) => {
        this.posting.set(false);
        this.comments.update((rows) => [...rows, comment]);
        this.commentsStatus.set('ready');
        control.setValue('');
        done?.();
      },
      error: () => {
        this.posting.set(false);
        this.toast.error('تعذر إرسال التعليق', 'Could not post the comment');
      },
    });
  }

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
      if (Number.isFinite(id) && id > 0) {
        this.store.dispatch(RequestsActions.loadDetail({ id }));
        // Untracked: loadComments writes the comments signal, and tracking that read here
        // would make the effect fetch again on every result. Clearing first keeps the previous
        // request's thread from showing under a different request while the new one loads.
        untracked(() => {
          this.comments.set([]);
          this.commentsStatus.set('loading');
          this.loadComments();
        });
      }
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
