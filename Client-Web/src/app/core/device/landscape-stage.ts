import { Injectable, computed, signal } from '@angular/core';

/** An upright phone. Tablets and desktops have enough room, so they are never turned. */
const UPRIGHT_PHONE = '(orientation: portrait) and (pointer: coarse) and (max-width: 600px)';
const SIDEWAYS_PHONE = '(orientation: landscape) and (pointer: coarse) and (max-height: 600px)';

/** Quarter turns of the page: 90 is clockwise, -90 is counterclockwise. */
export type StageTurn = 0 | 90 | -90;

/**
 * Keeps driving pages sideways and all other pages upright, however the phone is held.
 * We turn the page with CSS because Safari on iPhone does not let a website lock the screen orientation,
 * and because this also works when the phone's own rotation lock is on.
 */
@Injectable({ providedIn: 'root' })
export class LandscapeStage {
  private readonly landscapePage = signal(false);
  private readonly uprightPhone = signal(false);
  /** The turn that puts the page upright again on a phone that is held sideways. */
  private readonly sidewaysTurn = signal<StageTurn>(0);

  readonly turn = computed<StageTurn>(() => {
    if (this.landscapePage()) {
      return this.uprightPhone() ? 90 : 0;
    }
    return this.sidewaysTurn();
  });

  /** True while a landscape page is drawn a quarter turn clockwise on an upright phone. */
  readonly rotated = computed(() => this.landscapePage() && this.uprightPhone());

  constructor() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const upright = window.matchMedia(UPRIGHT_PHONE);
    this.uprightPhone.set(upright.matches);
    upright.addEventListener('change', (event) => this.uprightPhone.set(event.matches));

    const sideways = window.matchMedia(SIDEWAYS_PHONE);
    const update = () => this.sidewaysTurn.set(sideways.matches ? readSidewaysTurn() : 0);
    update();
    sideways.addEventListener('change', update);
    // From one side straight to the other the page stays landscape, so only this event tells.
    window.addEventListener('orientationchange', update);
  }

  setLandscapePage(landscape: boolean): void {
    this.landscapePage.set(landscape);
  }

  /** Pointer position inside an element. Browsers report touches in screen axes, also on a turned page. */
  localPoint(event: PointerEvent, element: Element): { x: number; y: number } {
    const rect = element.getBoundingClientRect();
    switch (this.turn()) {
      case 90:
        return { x: event.clientY - rect.top, y: rect.right - event.clientX };
      case -90:
        return { x: rect.bottom - event.clientY, y: event.clientX - rect.left };
      default:
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }
  }
}

function readSidewaysTurn(): StageTurn {
  // The old property is on purpose: iPhones before iOS 16.4 do not have screen.orientation.
  switch (window.orientation) {
    case 90:
      return -90;
    case -90:
    case 270:
      return 90;
    default:
      // For example an open keyboard that makes the page wider than high: the phone itself is still upright.
      return 0;
  }
}
