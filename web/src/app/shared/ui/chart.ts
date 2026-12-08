import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Chart, ChartConfiguration, ChartData, registerables } from 'chart.js';
import { FormatService } from '../../core/format/format.service';
import { I18nService } from '../../core/i18n/i18n.service';

Chart.register(...registerables);

export interface ChartPoint {
  label: string;
  value: number;
}

const PALETTES: Record<string, string[]> = {
  // Brand teals, then the accent, so a single series still reads as ours.
  brand: ['#0f6b57', '#2b8a72', '#63b39c', '#b9762f', '#7f8f88'],
  // Semantic status colours, matching the chips on the list page.
  status: ['#175cd3', '#b9762f', '#067647', '#b42318', '#7f8f88', '#0f6b57'],
  priority: ['#b42318', '#b9762f', '#0f6b57', '#7f8f88'],
};

/**
 * One chart element for the whole app: a Chart.js canvas drawn from our tokens,
 * with a data table underneath so the numbers never depend on seeing colour.
 */
@Component({
  selector: 'sanad-chart',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative w-full" [style.height.px]="height()">
      <canvas #canvas role="img" [attr.aria-label]="label()"></canvas>
    </div>
    <details class="mt-1.5">
      <summary class="cursor-pointer text-[11.5px] text-ink-500">
        {{ 'reports.dataTable' | translate }}
      </summary>
      <table class="ui-table mt-1.5">
        <thead>
          <tr>
            <th scope="col">{{ 'reports.label' | translate }}</th>
            <th scope="col" class="text-end">{{ 'reports.count' | translate }}</th>
          </tr>
        </thead>
        <tbody>
          @for (point of points(); track point.label) {
            <tr>
              <td>{{ point.label }}</td>
              <td class="num text-end">{{ format.number(point.value) }}</td>
            </tr>
          }
        </tbody>
      </table>
    </details>
  `,
})
export class SanadChart implements AfterViewInit, OnDestroy {
  readonly kind = input.required<'doughnut' | 'bar'>();
  readonly points = input.required<ChartPoint[]>();
  readonly label = input.required<string>();
  readonly height = input(220);
  readonly palette = input<'brand' | 'status' | 'priority'>('brand');

  readonly format = inject(FormatService);
  private readonly i18n = inject(I18nService);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private chart?: Chart;
  private ready = false;

  constructor() {
    // Redraw when the numbers or the language change; Chart.js animates the change.
    effect(() => {
      this.points();
      this.i18n.lang();
      if (this.ready) this.draw();
    });
  }

  ngAfterViewInit(): void {
    this.ready = true;
    this.draw();
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }

  private draw(): void {
    const element = this.canvas()?.nativeElement;
    if (!element) return;

    const rtl = document.documentElement.dir === 'rtl';
    const lang = this.i18n.lang() === 'ar' ? 'ar-EG' : 'en-US';
    const numbers = new Intl.NumberFormat(lang);
    const colours = PALETTES[this.palette()] ?? PALETTES['brand'];
    const points = this.points();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const family =
      getComputedStyle(document.body).fontFamily || 'IBM Plex Sans Arabic, system-ui, sans-serif';

    const data: ChartData = {
      labels: points.map((point) => point.label),
      datasets: [
        {
          data: points.map((point) => point.value),
          backgroundColor:
            this.kind() === 'doughnut'
              ? points.map((_, index) => colours[index % colours.length])
              : colours[0],
          hoverBackgroundColor:
            this.kind() === 'doughnut'
              ? points.map((_, index) => colours[index % colours.length])
              : (colours[1] ?? colours[0]),
          borderWidth: 0,
          borderRadius: this.kind() === 'bar' ? 8 : 0,
          barThickness: this.kind() === 'bar' ? 14 : undefined,
          spacing: this.kind() === 'doughnut' ? 2 : 0,
          hoverOffset: this.kind() === 'doughnut' ? 6 : 0,
        },
      ],
    };

    const config = {
      type: this.kind(),
      data,
      options: {
        indexAxis: this.kind() === 'bar' ? 'y' : undefined,
        responsive: true,
        maintainAspectRatio: false,
        animation: reduceMotion ? false : { duration: 650, easing: 'easeOutQuart' },
        layout: { padding: 4 },
        interaction: { mode: 'nearest', intersect: false },
        cutout: this.kind() === 'doughnut' ? '70%' : undefined,
        plugins: {
          legend: { display: false },
          tooltip: {
            rtl,
            backgroundColor: '#0c1512',
            titleColor: '#ffffff',
            bodyColor: '#e6ece9',
            padding: 10,
            cornerRadius: 8,
            displayColors: false,
            titleFont: { family, size: 12, weight: 600 },
            bodyFont: { family, size: 12 },
            callbacks: {
              label: (item: { raw: unknown }) =>
                `${numbers.format(Number(item.raw))} · ${
                  Math.round(
                    (Number(item.raw) / points.reduce((sum, p) => sum + p.value, 0)) * 100,
                  ) || 0
                }%`,
            },
          },
        },
        scales:
          this.kind() === 'bar'
            ? {
                x: {
                  display: false,
                  beginAtZero: true,
                  grid: { display: false },
                  border: { display: false },
                },
                y: {
                  reverse: rtl,
                  grid: { display: false },
                  border: { display: false },
                  ticks: {
                    color: '#43554e',
                    font: { family, size: 11.5 },
                    crossAlign: rtl ? 'far' : 'near',
                  },
                },
              }
            : {},
      },
    } as unknown as ChartConfiguration;

    Chart.defaults.font.family = family;

    if (this.chart) {
      this.chart.data = data;
      this.chart.options = config.options!;
      this.chart.update();
      return;
    }
    this.chart = new Chart(element, config);
  }
}
