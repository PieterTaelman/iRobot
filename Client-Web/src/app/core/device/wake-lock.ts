import { Injectable } from '@angular/core';

/** Keeps the phone screen awake while driving or recording a map. */
@Injectable({ providedIn: 'root' })
export class WakeLockService {
  private sentinel: WakeLockSentinel | null = null;

  async acquire(): Promise<void> {
    if (this.sentinel || typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      return;
    }
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => {
        this.sentinel = null;
      });
    } catch {
      // Ignored on browsers that deny wake lock.
    }
  }

  async release(): Promise<void> {
    if (!this.sentinel) {
      return;
    }
    try {
      await this.sentinel.release();
    } finally {
      this.sentinel = null;
    }
  }
}
