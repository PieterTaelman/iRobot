import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { MapsStore } from '../data-access/maps-store';
import { mapsPageEvents } from '../data-access/maps.events';

@Component({
  selector: 'irb-maps-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MapCanvas],
  template: `
    <section class="irb-page">
      <div class="flex items-center justify-between gap-2">
        <h1 class="irb-page-title">Maps</h1>
        <button
          type="button"
          aria-label="Add map"
          [attr.aria-expanded]="addMapOpen()"
          class="irb-icon-btn h-12 w-12"
          (click)="toggleAddMap()"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            class="h-6 w-6"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
          >
            <path stroke-linecap="round" d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>

      @if (addMapOpen()) {
        <form class="irb-card flex flex-col gap-3" (ngSubmit)="createMap()">
          <label for="new-map-name" class="text-sm font-bold text-irb-text">New map</label>
          <input
            #newMapInput
            id="new-map-name"
            name="newMapName"
            type="text"
            autocomplete="off"
            [(ngModel)]="newMapName"
            placeholder="e.g. Downstairs"
            class="min-h-12 w-full rounded-xl border border-irb-border bg-irb-subtle/50 px-3 text-irb-text"
          />
          <div class="flex gap-2">
            <button type="button" class="irb-btn-charcoal min-h-12 flex-1 text-sm" (click)="toggleAddMap()">
              Cancel
            </button>
            <button type="submit" class="irb-btn-primary min-h-12 flex-1 text-sm" [disabled]="!newMapName().trim()">
              Create
            </button>
          </div>
        </form>
      } @else if (mapsStore.maps().length === 0 && !mapsStore.selected() && !mapsStore.loading()) {
        <p class="m-0 text-sm text-irb-muted">There is no map yet. Tap + to add one.</p>
      }

      @if (mapsStore.maps().length > 0) {
        <div class="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5">
          @for (m of mapsStore.maps(); track m.id) {
            <button
              type="button"
              class="irb-touch min-h-12 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors"
              [class.border-irb-accent]="mapsStore.selected()?.id === m.id"
              [class.bg-irb-accent-soft]="mapsStore.selected()?.id === m.id"
              [class.text-irb-accent]="mapsStore.selected()?.id === m.id"
              [class.border-irb-border]="mapsStore.selected()?.id !== m.id"
              [class.bg-irb-panel]="mapsStore.selected()?.id !== m.id"
              [class.text-irb-text]="mapsStore.selected()?.id !== m.id"
              (click)="selectMap(m.id)"
            >
              {{ m.name }} (v{{ m.version }})
            </button>
          }
        </div>
      }

      @if (mapsStore.selected(); as map) {
        <div class="flex items-center gap-2">
          <a
            routerLink="/map/wizard"
            [queryParams]="{ mapId: map.id }"
            class="irb-btn-primary min-h-12 flex-1 px-4 text-sm"
          >
            + Add Zone
          </a>
          <button
            type="button"
            [attr.aria-label]="'Delete map ' + map.name"
            [attr.aria-expanded]="deleteMapOpen() === map.id"
            class="irb-touch flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl border-0 bg-irb-danger-soft text-irb-danger"
            (click)="toggleDeleteMap(map.id)"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              class="h-5 w-5"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"
              />
            </svg>
          </button>
        </div>

        @if (deleteMapOpen() === map.id) {
          <div class="irb-card flex flex-col gap-3" role="group" aria-label="Delete map">
            <p class="m-0 text-sm text-irb-text">
              Delete <strong>{{ map.name }}</strong> with all its zones and paths? This cannot be undone.
            </p>
            @if (isActiveMap(map.id)) {
              <p class="m-0 text-sm text-irb-text">
                The robot cleans with this map. If it is cleaning now, it stops.
                @if (nextMapName(map.id); as next) {
                  After this it uses <strong>{{ next }}</strong>.
                } @else {
                  It cannot clean until you create a new map.
                }
                Schedules for these zones will no longer start.
              </p>
            }
            <div class="flex gap-2">
              <button type="button" class="irb-btn-charcoal min-h-12 flex-1 text-sm" (click)="deleteMapOpen.set(null)">
                Cancel
              </button>
              <button
                type="button"
                class="irb-touch min-h-12 flex-1 cursor-pointer rounded-2xl border-0 bg-red-600 px-4 text-sm font-bold text-white"
                (click)="deleteMap(map.id)"
              >
                Delete map
              </button>
            </div>
          </div>
        }

        <irb-map-canvas
          [height]="320"
          [workAreas]="canvasAreas()"
          [noGoZones]="canvasNoGos()"
          [channels]="canvasChannels()"
          [pose]="canvasPose()"
        />
        <div class="flex flex-col gap-0.5 text-xs text-irb-muted">
          <span class="font-semibold">
            {{ map.workAreas.length }} cleaning · {{ map.noGoZones.length }} forbidden · {{ map.channels.length }} paths
          </span>
          <span>Pinch to zoom. Double tap to see the whole map.</span>
        </div>

        <div class="flex flex-col gap-2.5">
          @for (a of map.workAreas; track a.id) {
            <div class="irb-card flex items-center justify-between py-3">
              <div>
                <div class="text-sm font-bold text-irb-text">{{ a.name }}</div>
                <div class="text-xs text-irb-muted">{{ a.areaSquareMeters }} m² · {{ a.source }}</div>
              </div>
              <button
                type="button"
                class="irb-touch cursor-pointer rounded-xl border-0 bg-irb-danger-soft px-3 text-xs font-semibold text-irb-danger"
                (click)="deleteArea(map.id, a.id)"
              >
                Delete
              </button>
            </div>
          }
          @for (z of map.noGoZones; track z.id) {
            <div class="irb-card flex items-center justify-between border border-irb-accent/30 py-3">
              <div>
                <div class="text-sm font-bold text-irb-accent">Forbidden: {{ z.name }}</div>
                <div class="text-xs text-irb-muted">{{ z.source }}</div>
              </div>
              <button
                type="button"
                class="irb-touch cursor-pointer rounded-xl border-0 bg-irb-danger-soft px-3 text-xs font-semibold text-irb-danger"
                (click)="deleteNoGo(map.id, z.id)"
              >
                Delete
              </button>
            </div>
          }
          @for (c of map.channels; track c.id) {
            <div class="irb-card flex items-center justify-between border border-irb-border py-3">
              <div>
                <div class="text-sm font-bold text-irb-text">Path: {{ c.name }}</div>
                <div class="text-xs text-irb-muted">{{ c.widthMm }} mm</div>
              </div>
              <button
                type="button"
                class="irb-touch cursor-pointer rounded-xl border-0 bg-irb-danger-soft px-3 text-xs font-semibold text-irb-danger"
                (click)="deleteChannel(map.id, c.id)"
              >
                Delete
              </button>
            </div>
          }
        </div>
      }
    </section>
  `,
})
export class MapsPage implements OnInit {
  private readonly dispatcher = inject(Dispatcher);
  private readonly session = inject(ActiveRobotSession);
  protected readonly mapsStore = inject(MapsStore);
  private readonly link = inject(RobotLink);

  protected readonly newMapName = signal('');
  protected readonly addMapOpen = signal(false);
  private readonly newMapInput = viewChild<ElementRef<HTMLInputElement>>('newMapInput');
  /** Id of the map whose delete question is open. */
  protected readonly deleteMapOpen = signal<string | null>(null);

  protected readonly canvasAreas = computed(() =>
    (this.mapsStore.selected()?.workAreas ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      polygon: a.polygon,
      cleanByDefault: a.cleanByDefault,
    })),
  );

  protected readonly canvasNoGos = computed(() =>
    (this.mapsStore.selected()?.noGoZones ?? []).map((z) => ({
      id: z.id,
      name: z.name,
      polygon: z.polygon,
    })),
  );

  protected readonly canvasChannels = computed(() =>
    (this.mapsStore.selected()?.channels ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      polyline: c.polyline,
      widthMm: c.widthMm,
    })),
  );

  protected readonly canvasPose = computed(() => {
    const t = this.link.latestTelemetry();
    return t ? { x: t.x, y: t.y, theta: t.theta } : null;
  });

  constructor() {
    effect(() => this.newMapInput()?.nativeElement.focus());

    effect(() => {
      const maps = this.mapsStore.maps();
      if (!this.mapsStore.selected() && maps.length > 0) {
        const activeMapId = this.session.activeRobot()?.activeMapId;
        const preferred = maps.find((m) => m.id === activeMapId) ?? maps[0];
        this.dispatcher.dispatch(mapsPageEvents.detailRequested(preferred.id));
      }
    });
  }

  ngOnInit(): void {
    this.dispatcher.dispatch(mapsPageEvents.loadRequested(undefined));
  }

  protected selectMap(id: string): void {
    this.dispatcher.dispatch(mapsPageEvents.detailRequested(id));
  }

  protected toggleAddMap(): void {
    this.newMapName.set('');
    this.addMapOpen.update((open) => !open);
  }

  protected createMap(): void {
    const name = this.newMapName().trim();
    const robot = this.session.activeRobot();
    if (!name || !robot) return;
    this.dispatcher.dispatch(mapsPageEvents.createSubmitted({ robotId: robot.id, name }));
    this.toggleAddMap();
  }

  protected isActiveMap(id: string): boolean {
    return this.session.activeRobot()?.activeMapId === id;
  }

  /** The server lets the first other map take over, in the order of this list. */
  protected nextMapName(id: string): string | null {
    const robotId = this.session.activeRobot()?.id;
    return this.mapsStore.maps().find((m) => m.id !== id && m.robotId === robotId)?.name ?? null;
  }

  protected toggleDeleteMap(id: string): void {
    this.deleteMapOpen.update((open) => (open === id ? null : id));
  }

  protected deleteMap(id: string): void {
    this.deleteMapOpen.set(null);
    this.dispatcher.dispatch(mapsPageEvents.deleteClicked(id));
  }

  protected deleteArea(mapId: string, areaId: string): void {
    this.dispatcher.dispatch(mapsPageEvents.deleteWorkArea({ mapId, areaId }));
  }

  protected deleteNoGo(mapId: string, zoneId: string): void {
    this.dispatcher.dispatch(mapsPageEvents.deleteNoGoZone({ mapId, zoneId }));
  }

  protected deleteChannel(mapId: string, channelId: string): void {
    this.dispatcher.dispatch(mapsPageEvents.deleteChannel({ mapId, channelId }));
  }
}
