import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { FormatService } from '../../core/format/format.service';
import { SanadIcon } from '../../shared/ui/icon';

interface Shortcut {
  keys: string;
  labelKey: string;
}

/**
 * Help and about: the approval path explained in the product's own words, the keyboard shortcuts
 * that actually work, and the honest facts about a demo build on free hosting.
 */
@Component({
  selector: 'app-help-page',
  imports: [RouterLink, TranslatePipe, SanadIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './help.page.html',
})
export class HelpPage {
  readonly i18n = inject(I18nService);
  readonly format = inject(FormatService);
  readonly auth = inject(AuthService);

  readonly shortcuts: Shortcut[] = [
    { keys: 'G then D', labelKey: 'help.shortcut.dashboard' },
    { keys: 'G then R', labelKey: 'help.shortcut.requests' },
    { keys: 'G then N', labelKey: 'help.shortcut.notifications' },
    { keys: 'N', labelKey: 'help.shortcut.newRequest' },
    { keys: '?', labelKey: 'help.shortcut.help' },
  ];

  readonly steps = ['submit', 'review', 'decide', 'record'] as const;
}
