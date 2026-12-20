import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'irb-coming-soon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="irb-page">
      <h1 class="irb-page-title">{{ title() }}</h1>
      <div class="irb-card flex flex-col gap-2">
        <span class="irb-chip self-start">{{ phase() }}</span>
        <p class="m-0 text-irb-muted">{{ detail() }}</p>
      </div>
    </section>
  `,
})
export class ComingSoon {
  readonly title = input<string>('Coming soon');
  readonly phase = input<string>('Upcoming phase');
  readonly detail = input<string>('');
}
