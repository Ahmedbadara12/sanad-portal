import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Chart, ChartConfiguration, ChartData, ChartDataset, registerables } from 'chart.js';
import { FormatService } from '../../core/format/format.service';
import { I18nService } from '../../core/i18n/i18n.service';

Chart.register(...registerables);

export interface ChartPoint {
  label: string;
  value: number;
}

export interface ChartSeries {
  label: string;
  values: number[];
  color: string;
  /** The un-smoothed daily values, drawn as a faint line behind the main one. */
  backdrop?: number[];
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
      @if (isEmpty()) {
        <div
          class="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-lg bg-canvas/70 px-3 text-center"
        >
          <span class="text-[12.5px] font-medium text-ink-600">{{
            'charts.empty' | translate
          }}</span>
          <span class="text-[11.5px] text-ink-500">{{ 'charts.emptyHint' | translate }}</span>
        </div>
      }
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
          @for (row of tableRows(); track row.label) {
            <tr>
              <td>{{ row.label }}</td>
              <td class="num text-end">{{ format.number(row.value) }}</td>
            </tr>
          }
        </tbody>
      </table>
    </details>
  `,
})
export class SanadChart implements AfterViewInit, OnDestroy {
  readonly kind = input.required<'doughnut' | 'bar' | 'line'>();
  readonly points = input<ChartPoint[]>([]);
  readonly labels = input<string[]>([]);
  readonly series = input<ChartSeries[]>([]);
  readonly label = input.required<string>();
  readonly height = input(220);
  readonly referenceValue = input<number | null>(null);
  readonly palette = input<'brand' | 'status' | 'priority'>('brand');

  readonly format = inject(FormatService);
  private readonly i18n = inject(I18nService);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private chart?: Chart;
  private ready = false;

  /** A window with nothing in it gets a written empty state, never an invented line. */
  readonly isEmpty = computed(() => {
    if (this.kind() === 'line') {
      return this.series().every((item) => item.values.every((value) => value === 0));
    }
    return this.points().length === 0;
  });

  readonly tableRows = computed<ChartPoint[]>(() => {
    if (this.kind() === 'line') {
      const labels = this.labels();
      return this.series().flatMap((item) =>
        item.values.map((value, index) => ({
          label: `${labels[index] ?? ''} · ${item.label}`,
          value,
        })),
      );
    }
    return this.points();
  });

  constructor() {
    // Redraw when the numbers or the language change; Chart.js animates the change.
    effect(() => {
      this.points();
      this.series();
      this.labels();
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

    if (this.isEmpty()) {
      this.chart?.destroy();
      this.chart = undefined;
      return;
    }

    const rtl = document.documentElement.dir === 'rtl';
    const lang = this.i18n.lang() === 'ar' ? 'ar-EG' : 'en-US';
    const numbers = new Intl.NumberFormat(lang);
    const colours = PALETTES[this.palette()] ?? PALETTES['brand'];
    const points = this.points();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const family =
      getComputedStyle(document.body).fontFamily || 'IBM Plex Sans Arabic, system-ui, sans-serif';

    const data: ChartData = this.buildData(colours, points, element);
    const total = points.reduce((sum, point) => sum + point.value, 0);

    const config = {
      type: this.kind(),
      data,
      options: {
        indexAxis: this.kind() === 'bar' ? 'y' : undefined,
        responsive: true,
        maintainAspectRatio: false,
        animation: reduceMotion ? false : { duration: 650, easing: 'easeOutQuart' },
        layout: { padding: 4 },
        interaction: {
          mode: this.kind() === 'line' ? 'index' : 'nearest',
          intersect: false,
        },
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
              label: (item: { raw: unknown }) => {
                const value = Number(item.raw);
                if (this.kind() !== 'doughnut') return numbers.format(value);
                const share = total === 0 ? 0 : Math.round((value / total) * 100);
                return `${numbers.format(value)} · ${numbers.format(share)}%`;
              },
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
            : this.kind() === 'line'
              ? {
                  x: {
                    grid: { display: false },
                    border: { display: false },
                    ticks: {
                      color: '#43554e',
                      font: { family, size: 11 },
                      maxRotation: 0,
                      autoSkip: true,
                      maxTicksLimit: this.tickLimit(element),
                    },
                  },
                  y: {
                    beginAtZero: true,
                    suggestedMax: this.axisMax(),
                    position: rtl ? 'right' : 'left',
                    grid: { color: 'rgba(15, 107, 87, 0.08)' },
                    border: { display: false },
                    ticks: {
                      color: '#43554e',
                      font: { family, size: 11 },
                      precision: 0,
                      maxTicksLimit: 5,
                      callback: (value: string | number) => numbers.format(Number(value)),
                    },
                  },
                }
              : {},
      },
    } as unknown as ChartConfiguration;

    const reference = this.referenceValue();
    const referenceLine = {
      id: 'sanadReference',
      afterDatasetsDraw: (instance: Chart) => {
        if (reference === null || reference === undefined) return;
        const { ctx, chartArea, scales } = instance;
        const y = scales['y']?.getPixelForValue(reference);
        if (!chartArea || y === undefined) return;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(12, 21, 18, 0.22)';
        ctx.beginPath();
        ctx.moveTo(chartArea.left, y);
        ctx.lineTo(chartArea.right, y);
        ctx.stroke();
        ctx.restore();
      },
    };

    Chart.defaults.font.family = family;

    if (this.chart) {
      this.chart.data = data;
      this.chart.options = config.options!;
      this.chart.update();
      return;
    }
    this.chart = new Chart(element, { ...config, plugins: [referenceLine] });
  }

  private buildData(
    colours: string[],
    points: ChartPoint[],
    element: HTMLCanvasElement,
  ): ChartData {
    if (this.kind() === 'line') {
      const area = element.clientHeight || this.height();
      const datasets: ChartDataset[] = [];
      for (const item of this.series()) {
        if (item.backdrop?.length) {
          datasets.push({
            label: `${item.label} ·`,
            data: item.backdrop,
            borderColor: this.withAlpha(item.color, 0.28),
            backgroundColor: 'transparent',
            fill: false,
            tension: 0.3,
            borderWidth: 1,
            pointRadius: 0,
            pointHoverRadius: 0,
          });
        }
        datasets.push({
          label: item.label,
          data: item.values,
          borderColor: item.color,
          backgroundColor: this.areaFill(element, item.color, area),
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointHoverBackgroundColor: item.color,
          pointHoverBorderColor: '#ffffff',
          pointHoverBorderWidth: 2,
        });
      }
      return { labels: this.labels(), datasets };
    }

    return {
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
  }

  /** Soft area fill under a line: the series colour fading out by the baseline. */
  private areaFill(element: HTMLCanvasElement, colour: string, height: number): CanvasGradient {
    const context = element.getContext('2d');
    if (!context) return colour as unknown as CanvasGradient;
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, this.withAlpha(colour, 0.24));
    gradient.addColorStop(1, this.withAlpha(colour, 0.02));
    return gradient;
  }

  /** Fewer date labels on a narrow card so they never collide. */
  private tickLimit(element: HTMLCanvasElement): number {
    const width = element.clientWidth || 600;
    if (width < 420) return 4;
    if (width < 700) return 5;
    return 7;
  }

  /** Whole-number axis: the peak rounded up with a little headroom, never a stray 2.5. */
  private axisMax(): number | undefined {
    if (this.kind() !== 'line') return undefined;
    const peak = Math.max(
      0,
      ...this.series().flatMap((item) => [...item.values, ...(item.backdrop ?? [])]),
    );
    return Math.max(1, Math.ceil(peak * 1.15));
  }

  private withAlpha(hex: string, alpha: number): string {
    const value = hex.replace('#', '');
    const red = parseInt(value.slice(0, 2), 16);
    const green = parseInt(value.slice(2, 4), 16);
    const blue = parseInt(value.slice(4, 6), 16);
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }
}
