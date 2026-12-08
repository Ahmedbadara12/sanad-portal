import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';
import { SANAD_ICONS } from './icons';

/**
 * The app's only icon element. It resolves a registry name to icon data and
 * hands it to Lucide, so a name that is not in the registry draws nothing
 * instead of throwing inside the page that uses it.
 */
@Component({
  selector: 'sanad-icon',
  imports: [LucideAngularModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (icon(); as data) {
      <lucide-icon [img]="data" [size]="size()" [strokeWidth]="strokeWidth()" aria-hidden="true" />
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      line-height: 0;
    }
  `,
})
export class SanadIcon {
  readonly name = input.required<string>();
  readonly size = input(18);
  readonly strokeWidth = input(2);

  readonly icon = computed(() => SANAD_ICONS[this.name()] ?? null);
}
