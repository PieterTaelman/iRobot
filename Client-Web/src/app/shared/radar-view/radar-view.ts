import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const CENTER = 183;
const ROBOT_RADIUS = 29;
const INNER_RADIUS = 64;
const OUTER_RADIUS = 175;

/**
 * The robot in the middle of a radar with rings. It knows nothing about Bluetooth, so other sensors can use it too.
 * A sensor without a direction lights a whole ring: a dot would suggest a place that nobody measured.
 */
@Component({
  selector: 'irb-radar-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative mx-auto block overflow-hidden aspect-square w-full max-w-[420px]',
    role: 'img',
    '[attr.aria-label]': 'label()',
  },
  template: `
    @if (sweeping()) {
      <div class="irb-radar-sweep absolute inset-[2.2%] rounded-full" [class.opacity-40]="lit() === null"></div>
    }
    <svg aria-hidden="true" viewBox="0 0 366 366" class="absolute inset-0 h-full w-full">
      @for (ring of ringShapes(); track $index) {
        <circle
          cx="183"
          cy="183"
          [attr.r]="ring.outer"
          fill="none"
          stroke="var(--irb-strong)"
          stroke-width="1.5"
          [attr.stroke-dasharray]="sweeping() ? null : '4 6'"
        />
      }
      @if (litShape(); as ring) {
        <g class="irb-radar-lit" fill="none" stroke="var(--irb-accent)">
          <circle cx="183" cy="183" [attr.r]="ring.middle" [attr.stroke-width]="ring.width + 14" opacity="0.12" />
          <circle cx="183" cy="183" [attr.r]="ring.middle" [attr.stroke-width]="ring.width" opacity="0.34" />
          <circle cx="183" cy="183" [attr.r]="ring.outer" stroke-width="3" />
          <circle cx="183" cy="183" [attr.r]="ring.inner" stroke-width="3" />
        </g>
      }

      <g transform="translate(183 183)">
        <circle r="29" fill="var(--irb-bg)" />
        <circle r="26" fill="var(--irb-text)" />
        <path
          d="M-19.4 -11.2A22.4 22.4 0 0 1 19.4 -11.2"
          fill="none"
          stroke="var(--irb-bg)"
          stroke-opacity="0.45"
          stroke-width="2"
        />
        <circle r="8" fill="var(--irb-accent)" />
        <path d="M0 -21l5 7h-10z" fill="var(--irb-accent)" />
      </g>

      @for (pill of pills(); track $index) {
        <rect
          [attr.x]="183 - pill.width / 2"
          [attr.y]="pill.y - 10"
          [attr.width]="pill.width"
          height="20"
          rx="10"
          [attr.fill]="pill.lit ? 'var(--irb-accent)' : 'var(--irb-panel)'"
        />
        <text
          x="183"
          [attr.y]="pill.y + 4"
          text-anchor="middle"
          font-size="11.5"
          font-weight="600"
          [attr.fill]="pill.lit ? 'var(--irb-accent-contrast)' : 'var(--irb-text-muted)'"
        >
          {{ pill.text }}
        </text>
      }
    </svg>
  `,
  styles: `
    .irb-radar-sweep {
      background: conic-gradient(
        transparent 280deg,
        color-mix(in srgb, var(--irb-accent) 45%, transparent) 359deg,
        transparent 360deg
      );
      animation: irb-radar-turn 3.6s linear infinite;
    }
    .irb-radar-lit {
      animation: irb-radar-glow 1.8s ease-in-out infinite alternate;
    }
    @keyframes irb-radar-turn {
      to {
        transform: rotate(360deg);
      }
    }
    @keyframes irb-radar-glow {
      from {
        opacity: 0.7;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .irb-radar-sweep,
      .irb-radar-lit {
        animation: none;
      }
    }
  `,
})
export class RadarView {
  /** Names of the rings, from the robot to the outside. */
  readonly rings = input.required<readonly string[]>();
  /** Index of the ring that lights up. */
  readonly lit = input<number | null>(null);
  /** What was found there, shown at the top of the lit ring. */
  readonly litName = input<string>('');
  readonly sweeping = input<boolean>(false);
  /** Says in words what the drawing shows. */
  readonly label = input.required<string>();

  protected readonly ringShapes = computed(() => {
    const count = this.rings().length;
    const step = count > 1 ? (OUTER_RADIUS - INNER_RADIUS) / (count - 1) : 0;
    return this.rings().map((_, i) => {
      const inner = i === 0 ? ROBOT_RADIUS : INNER_RADIUS + (i - 1) * step;
      const outer = INNER_RADIUS + i * step;
      return { inner, outer, middle: (inner + outer) / 2, width: outer - inner };
    });
  });

  protected readonly litShape = computed(() => this.ringShapes()[this.lit() ?? -1] ?? null);

  protected readonly pills = computed(() => {
    const pill = (text: string, y: number, lit: boolean) => ({ text, y, lit, width: text.length * 6.7 + 18 });
    const names = this.rings().map((name, i) => pill(name, CENTER + this.ringShapes()[i].middle, i === this.lit()));
    const shape = this.litShape();
    return shape && this.litName() ? [...names, pill(this.litName(), CENTER - shape.middle, true)] : names;
  });
}
