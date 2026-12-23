import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RobotScreensStore } from '../data-access/robot-screens-store';

/** Live copy of the M5Stack display. View only: a tap here does nothing on the robot. */
@Component({
  selector: 'irb-robot-screen-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './robot-screen-view.html',
})
export class RobotScreenView {
  readonly robotId = input.required<string>();

  private readonly store = inject(RobotScreensStore);

  protected readonly screen = computed(() => this.store.screens()[this.robotId()] ?? null);
  // Pixel sizes of the three display fonts: small, medium and large.
  protected readonly fontSizes = [14, 17, 34];
  // The display places left-aligned text by its top, SVG by its baseline.
  protected readonly baselines = [13, 17, 34];
}
