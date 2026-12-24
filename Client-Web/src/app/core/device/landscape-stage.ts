import { Injectable, computed, signal } from '@angular/core';

/** An upright phone. Tablets and desktops have enough room, so they are never turned. */
const UPRIGHT_PHONE = '(orientation: portrait) and (pointer: coarse) and (max-width: 600px)';

/**
 * Shows landscape pages sideways while the phone itself is still upright.
 * We turn the page with CSS because Safari on iPhone does not let a website lock the screen orientation,
 * and because this also works when the phone's own rotation lock is on.
 */
@Injectable({ providedIn: 'root' })
export class LandscapeStage {
  private readonly landscapePage = signal(false);
  private readonly uprightPhone = signal(false);

  /** True while the page is drawn a quarter turn clockwise. */
  readonly rotated = computed(() => this.landscapePage() && this.uprightPhone());

  constructor() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const query = window.matchMedia(UPRIGHT_PHONE);
    this.uprightPhone.set(query.matches);
    query.addEventListener('change', (event) => this.uprightPhone.set(event.matches));
  }

  setLandscapePage(landscape: boolean): void {
    this.landscapePage.set(landscape);
  }

  /** Pointer position inside an element. Browsers report touches in screen axes, also on a turned page. */
  localPoint(event: PointerEvent, element: Element): { x: number; y: number } {
    const rect = element.getBoundingClientRect();
    return this.rotated()
      ? { x: event.clientY - rect.top, y: rect.right - event.clientX }
      : { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
}
