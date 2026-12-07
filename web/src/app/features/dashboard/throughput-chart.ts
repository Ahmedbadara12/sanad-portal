import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ThroughputPoint } from '../../store/requests/models';
import { FormatService } from '../../core/format/format.service';

/** Hand-built SVG bars: no chart library in the bundle for two series over fourteen days. */
@Component({
  selector: 'app-throughput-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="chart">
      <figcaption class="legend">
        <span class="legend-item"><i class="swatch swatch-created"></i>{{ createdLabel() }}</span>
        <span class="legend-item"><i class="swatch swatch-decided"></i>{{ decidedLabel() }}</span>
      </figcaption>

      <svg
        [attr.viewBox]="'0 0 ' + width + ' ' + height"
        role="img"
        [attr.aria-label]="ariaLabel()"
      >
        @for (tick of ticks(); track tick) {
          <line
            [attr.x1]="pad"
            [attr.x2]="width - pad"
            [attr.y1]="tick"
            [attr.y2]="tick"
            class="grid"
          />
        }
        @for (bar of bars(); track bar.date) {
          <g>
            <rect
              [attr.x]="bar.x"
              [attr.y]="bar.createdY"
              [attr.width]="barWidth"
              [attr.height]="bar.createdHeight"
              rx="3"
              class="bar-created"
            />
            <rect
              [attr.x]="bar.x + barWidth + 2"
              [attr.y]="bar.decidedY"
              [attr.width]="barWidth"
              [attr.height]="bar.decidedHeight"
              rx="3"
              class="bar-decided"
            />
            <title>{{ bar.date }} — {{ bar.created }} / {{ bar.decided }}</title>
          </g>
        }
      </svg>

      <div class="axis">
        @for (bar of bars(); track bar.date) {
          <span class="axis-label">{{ format.date(bar.date, 'short') }}</span>
        }
      </div>
    </figure>
  `,
  styles: [
    `
      .chart {
        margin: 0;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .legend {
        display: flex;
        gap: 16px;
        font-size: 12.5px;
        color: var(--ink-500);
      }
      .legend-item {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .swatch {
        width: 10px;
        height: 10px;
        border-radius: 3px;
        display: inline-block;
      }
      .swatch-created {
        background: #0f6b57;
      }
      .swatch-decided {
        background: #c8873f;
      }
      svg {
        width: 100%;
        height: auto;
        display: block;
      }
      .grid {
        stroke: var(--line);
        stroke-width: 1;
      }
      .bar-created {
        fill: #0f6b57;
      }
      .bar-decided {
        fill: #c8873f;
      }
      .axis {
        display: flex;
        justify-content: space-between;
        gap: 2px;
        font-size: 10.5px;
        color: var(--ink-300);
      }
      .axis-label {
        flex: 1;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
      }
      @media (max-width: 700px) {
        .axis-label:nth-child(even) {
          display: none;
        }
      }
    `,
  ],
})
export class ThroughputChart {
  readonly points = input.required<ThroughputPoint[]>();
  readonly createdLabel = input('Incoming');
  readonly decidedLabel = input('Decisions');

  readonly width = 640;
  readonly height = 200;
  readonly pad = 8;
  readonly barWidth = 12;

  readonly format = inject(FormatService);

  private readonly max = computed(() =>
    Math.max(1, ...this.points().map((p) => Math.max(p.created, p.decided))),
  );

  readonly ticks = computed(() => [20, 60, 100, 140, 180]);

  readonly bars = computed(() =>
    this.points().map((point, index) => {
      const slot = (this.width - this.pad * 2) / Math.max(1, this.points().length);
      const x = this.pad + index * slot + (slot - (this.barWidth * 2 + 2)) / 2;
      const scale = (value: number) => Math.round((value / this.max()) * 150);
      return {
        date: point.date,
        created: point.created,
        decided: point.decided,
        x,
        createdHeight: scale(point.created),
        decidedHeight: scale(point.decided),
        createdY: 180 - scale(point.created),
        decidedY: 180 - scale(point.decided),
      };
    }),
  );

  readonly ariaLabel = computed(() => {
    const totalCreated = this.points().reduce((sum, p) => sum + p.created, 0);
    const totalDecided = this.points().reduce((sum, p) => sum + p.decided, 0);
    return `${this.createdLabel()}: ${totalCreated}. ${this.decidedLabel()}: ${totalDecided}.`;
  });
}
