import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
  untracked,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ApiClient } from '../../../core/api/api-client';
import { AiService, AssistResult, DocumentCheck } from '../../../core/ai/ai.service';
import { Store } from '@ngrx/store';
import { SanadIcon } from '../../../shared/ui/icon';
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

@Component({
  selector: 'app-request-detail-page',
  imports: [TranslatePipe, StatusBadge, PriorityBadge, ReactiveFormsModule, SanadIcon, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './request-detail.page.html',
  styleUrl: './request-detail.page.scss',
})
export class RequestDetailPage {
  private readonly store = inject(Store);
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

  readonly ai = inject(AiService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);

  // ---------- threaded comments ----------
  readonly comments = signal<RequestComment[]>([]);
  readonly commentsStatus = signal<'loading' | 'ready' | 'error'>('loading');
  readonly posting = signal(false);
  readonly replyTo = signal<number | null>(null);
  readonly newComment = new FormControl('', { nonNullable: true });
  readonly replyBody = new FormControl('', { nonNullable: true });

  readonly roots = computed(() => this.comments().filter((comment) => comment.parentId === null));

  // ---------- assistant draft ----------
  readonly assist = signal<AssistResult | null>(null);
  readonly assistLoading = signal(false);
  readonly assistError = signal('');
  /** Text the model has written so far, shown while the reply is still arriving. */
  readonly assistPartial = signal('');
  private assistCancel: (() => void) | null = null;

  /** Asks the server for a draft; nothing is posted until the officer presses the normal button. */
  draftWithAssistant(): void {
    const id = Number(this.id());
    if (!id || this.assistLoading()) return;
    this.assistLoading.set(true);
    this.assistError.set('');
    this.assist.set(null);
    this.assistPartial.set('');

    const stream = this.ai.assistStream(id, this.i18n.lang(), (draft) => {
      this.assistPartial.set(draft);
    });
    this.assistCancel = stream.cancel;

    stream.done
      .then((result) => {
        if (result) this.assist.set(result);
        else if (!this.assistPartial()) this.assistError.set(this.i18n.t('ai.error'));
        this.assistLoading.set(false);
        this.assistCancel = null;
      })
      .catch((error: unknown) => {
        this.assistLoading.set(false);
        this.assistCancel = null;
        if ((error as Error)?.name === 'AbortError') return;
        this.assistError.set(this.i18n.t('ai.error'));
      });
  }

  // ---------- document check ----------
  readonly docCheckBusy = signal<number | null>(null);
  readonly docCheck = signal<{ id: number; result: DocumentCheck } | null>(null);
  readonly docCheckError = signal('');

  /** Sends one attachment to be read. Opt-in per file, and nothing on the request changes. */
  checkDocument(attachment: { id: number }): void {
    const id = Number(this.id());
    if (!id || this.docCheckBusy() !== null) return;
    this.docCheckBusy.set(attachment.id);
    this.docCheckError.set('');
    this.docCheck.set(null);
    this.ai.checkDocument(id, attachment.id, this.i18n.lang()).subscribe({
      next: (result) => {
        this.docCheck.set({ id: attachment.id, result });
        this.docCheckBusy.set(null);
      },
      error: () => {
        this.docCheckError.set(this.i18n.t('ai.docError'));
        this.docCheckBusy.set(null);
      },
    });
  }

  findingTone(status: string): string {
    return status === 'ok'
      ? 'var(--color-success)'
      : status === 'missing'
        ? 'var(--color-warning)'
        : 'var(--color-ink-400)';
  }

  /** Stops the draft and the upstream call behind it, keeping whatever text already arrived. */
  stopAssistant(): void {
    this.assistCancel?.();
    this.assistCancel = null;
    this.assistLoading.set(false);
  }

  useDraft(): void {
    const draft = this.assist()?.draftReply ?? '';
    if (draft) this.newComment.setValue(draft);
  }

  dismissAssist(): void {
    this.assist.set(null);
    this.assistError.set('');
  }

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

  readonly letterBusy = signal(false);

  readonly canDownloadLetter = computed(() => {
    const status = this.detail()?.status;
    return this.auth.isOfficer() && (status === 'Approved' || status === 'Rejected');
  });

  /** The letter needs a written reason; the API refuses without one, so the button says why. */
  readonly letterBlocked = computed(() => {
    const detail = this.detail();
    return this.canDownloadLetter() && !(detail?.decisionComment ?? '').trim();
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

  /** The claimed value against the line items: computed here, never asked of the model. */
  readonly amountCheck = computed(() => {
    const amount = this.detail()?.amount ?? null;
    if (amount === null) return null;
    const total = this.itemsTotal();
    return { amount, total, matches: Math.abs(amount - total) < 0.01 };
  });

  constructor() {
    this.ai.loadStatus();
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

  readonly decisionPrompt = signal<'approve' | 'reject' | null>(null);
  readonly decisionComment = signal('');

  /** Escape closes whichever overlay is open, even when focus is outside it. */
  @HostListener('document:keydown.escape')
  closeOverlays(): void {
    if (this.preview()) {
      this.closePreview();
      return;
    }
    if (this.decisionPrompt()) this.cancelDecision();
  }

  readonly decisionBox = viewChild<ElementRef<HTMLTextAreaElement>>('decisionBox');

  openDecision(decision: 'approve' | 'reject'): void {
    this.decisionComment.set('');
    this.decisionPrompt.set(decision);
    // Move focus into the dialog so Escape and typing land where the user expects.
    // Wait a tick: the dialog is rendered by the change-detection pass that follows this click.
    setTimeout(() => this.decisionBox()?.nativeElement.focus(), 0);
  }

  cancelDecision(): void {
    this.decisionPrompt.set(null);
    this.decisionComment.set('');
  }

  confirmDecision(): void {
    const detail = this.detail();
    const decision = this.decisionPrompt();
    if (!detail || !decision) return;
    if (decision === 'reject' && !this.decisionComment().trim()) return;

    this.store.dispatch(
      RequestsActions.decide({
        id: detail.id,
        decision,
        comment: this.decisionComment().trim(),
        previousStatus: detail.status,
      }),
    );
    this.cancelDecision();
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
  // ---------- attachment preview and download ----------
  /** Images and PDFs preview in place; everything else downloads. */
  private readonly previewLimit = 8 * 1024 * 1024;

  readonly preview = signal<{
    attachment: Attachment;
    url: string;
    safeUrl: SafeResourceUrl | null;
  } | null>(null);
  readonly previewStatus = signal<'loading' | 'ready' | 'error' | 'too_large'>('loading');
  readonly downloadBusy = signal<number | null>(null);

  isPreviewable(attachment: Attachment): boolean {
    return (
      attachment.contentType.startsWith('image/') || attachment.contentType === 'application/pdf'
    );
  }

  fileKind(attachment: Attachment): string {
    if (attachment.contentType === 'application/pdf') return 'PDF';
    if (attachment.contentType === 'image/png') return 'PNG';
    if (attachment.contentType === 'image/jpeg') return 'JPG';
    const [, subtype] = attachment.contentType.split('/');
    return (subtype ?? 'FILE').slice(0, 4).toUpperCase();
  }

  openPreview(attachment: Attachment): void {
    this.revokePreview();
    this.preview.set({ attachment, url: '', safeUrl: null });
    if (attachment.sizeBytes > this.previewLimit) {
      this.previewStatus.set('too_large');
      return;
    }
    this.previewStatus.set('loading');
    this.api.download(`/api/attachments/${attachment.id}`).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        // Angular blocks blob: URLs in an iframe src unless they are trusted explicitly.
        this.preview.set({
          attachment,
          url,
          safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(url),
        });
        this.previewStatus.set('ready');
      },
      error: () => this.previewStatus.set('error'),
    });
  }

  closePreview(): void {
    this.revokePreview();
    this.preview.set(null);
  }

  /** Some browsers refuse to render a PDF inside a frame; opening the blob in a tab always works. */
  openInTab(): void {
    const current = this.preview();
    if (current?.url) window.open(current.url, '_blank', 'noopener');
  }

  retryPreview(): void {
    const current = this.preview();
    if (current) this.openPreview(current.attachment);
  }

  private revokePreview(): void {
    const current = this.preview();
    if (current?.url) URL.revokeObjectURL(current.url);
  }

  /** The official decision letter: a PDF the API generates from the request itself. */
  downloadLetter(): void {
    const detail = this.detail();
    if (!detail || this.letterBusy()) return;
    this.letterBusy.set(true);
    this.api.download(`/api/requests/${detail.id}/decision-letter`).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${detail.reference}.pdf`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.letterBusy.set(false);
      },
      error: () => {
        this.letterBusy.set(false);
        this.toast.error('تعذر إصدار الخطاب', 'Could not issue the letter');
      },
    });
  }

  download(attachment: Attachment): void {
    if (this.downloadBusy() !== null) return;
    this.downloadBusy.set(attachment.id);
    this.api.download(`/api/attachments/${attachment.id}`).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.fileName;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.downloadBusy.set(null);
      },
      error: () => {
        this.downloadBusy.set(null);
        this.toast.error('تعذر تنزيل الملف', 'Could not download the file');
      },
    });
  }
}
