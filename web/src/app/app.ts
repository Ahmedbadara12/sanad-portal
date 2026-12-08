import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18nService } from './core/i18n/i18n.service';
import { ShortcutService } from './core/shortcuts/shortcut.service';
import { ToastService } from './core/toast/toast.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, TranslatePipe, LucideAngularModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="skip-link" href="#main">{{ 'app.skipToContent' | translate }}</a>
    <router-outlet />

    <!-- Single polite live region for global notices: screen readers announce each toast once. -->
    <div class="toast-host" role="status" aria-live="polite" aria-atomic="false">
      @for (toast of toasts(); track toast.id) {
        <div class="toast" [class]="'toast toast-' + toast.tone">
          <span class="toast-text">{{
            i18n.lang() === 'ar' ? toast.messageAr : toast.messageEn
          }}</span>
          <button
            type="button"
            class="toast-close"
            (click)="dismiss(toast.id)"
            [attr.aria-label]="'common.close' | translate"
          >
            <lucide-icon name="x" [size]="14" />
          </button>
        </div>
      }
    </div>
  `,
})
export class App {
  private readonly toastService = inject(ToastService);
  private readonly shortcuts = inject(ShortcutService);
  readonly i18n = inject(I18nService);
  readonly toasts = this.toastService.toasts;

  constructor() {
    this.shortcuts.start();
  }

  dismiss(id: number): void {
    this.toastService.dismiss(id);
  }
}
