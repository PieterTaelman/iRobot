import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { GeoPoint } from '../../../core/robot-link/robot-link.models';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { RobotsStore } from '../../robots/data-access/robots-store';
import { robotsPageEvents } from '../../robots/data-access/robots.events';
import { MapsStore } from '../data-access/maps-store';
import { mapsPageEvents } from '../data-access/maps.events';

@Component({
  selector: 'irb-maps-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MapCanvas],
  template: `
    <div class="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <div class="flex items-center justify-between gap-2">
        <h1 class="font-display text-xl font-bold text-irb-text">Maps</h1>
        <a
          routerLink="/map/wizard"
          class="irb-touch inline-flex items-center rounded-lg bg-irb-accent px-4 text-sm font-semibold text-white no-underline"
        >
          Mapping Wizard
        </a>
      </div>

      <div class="flex gap-2">
        <input
          type="text"
          [(ngModel)]="newMapName"
          placeholder="New map name"
          class="min-h-12 flex-1 rounded-lg border border-irb-border bg-irb-panel px-3 text-sm text-irb-text"
        />
        <button
          type="button"
          class="irb-touch rounded-lg border border-irb-border bg-irb-panel px-4 text-sm font-semibold text-irb-text"
          (click)="createMap()"
        >
          Create
        </button>
      </div>

      @if (mapsStore.maps().length > 0) {
        <div class="flex flex-wrap gap-2">
          @for (m of mapsStore.maps(); track m.id) {
            <button
              type="button"
              class="irb-touch rounded-lg border px-3 text-sm font-medium"
              [class.border-irb-accent]="mapsStore.selected()?.id === m.id"
              [class.bg-irb-accent-soft]="mapsStore.selected()?.id === m.id"
              [class.border-irb-border]="mapsStore.selected()?.id !== m.id"
              (click)="selectMap(m.id)"
            >
              {{ m.name }} (v{{ m.version }})
            </button>
          }
        </div>
      }

      @if (mapsStore.selected(); as map) {
        <div class="flex items-center justify-between">
          <span class="text-sm text-irb-muted">
            {{ map.workAreas.length }} areas · {{ map.noGoZones.length }} no-go · {{ map.channels.length }} channels
          </span>
          <button
            type="button"
            class="irb-touch rounded-lg border px-3 text-xs font-semibold"
            [class.border-red-500]="drawMode() === 'rect'"
            [class.text-red-400]="drawMode() === 'rect'"
            (click)="toggleDrawNoGo()"
          >
            {{ drawMode() === 'rect' ? 'Drag to draw no-go…' : '+ Draw No-Go' }}
          </button>
        </div>

        <irb-map-canvas
          [height]="320"
          [workAreas]="canvasAreas()"
          [noGoZones]="canvasNoGos()"
          [channels]="canvasChannels()"
          [pose]="canvasPose()"
          [drawMode]="drawMode()"
          (rectDrawn)="onNoGoDrawn($event)"
        />

        <div class="flex flex-col gap-2">
          @for (a of map.workAreas; track a.id) {
            <div class="flex items-center justify-between rounded-lg border border-irb-border bg-irb-panel px-3 py-2">
              <div>
                <div class="text-sm font-semibold text-irb-text">{{ a.name }}</div>
                <div class="text-xs text-irb-muted">{{ a.areaSquareMeters }} m² · {{ a.source }}</div>
              </div>
              <button type="button" class="irb-touch px-3 text-xs text-red-400" (click)="deleteArea(map.id, a.id)">
                Delete
              </button>
            </div>
          }
          @for (z of map.noGoZones; track z.id) {
            <div class="flex items-center justify-between rounded-lg border border-red-900/50 bg-irb-panel px-3 py-2">
              <div class="text-sm font-semibold text-red-300">No-go: {{ z.name }}</div>
              <button type="button" class="irb-touch px-3 text-xs text-red-400" (click)="deleteNoGo(map.id, z.id)">
                Delete
              </button>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class MapsPage implements OnInit {
  private readonly dispatcher = inject(Dispatcher);
  private readonly robotsStore = inject(RobotsStore);
  protected readonly mapsStore = inject(MapsStore);
  private readonly link = inject(RobotLink);

  protected newMapName = '';
  protected readonly drawMode = signal<'none' | 'rect'>('none');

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

  ngOnInit(): void {
    this.dispatcher.dispatch(robotsPageEvents.loadRequested({ page: 1, pageSize: 10 }));
    this.dispatcher.dispatch(mapsPageEvents.loadRequested(undefined));
  }

  protected selectMap(id: string): void {
    this.dispatcher.dispatch(mapsPageEvents.detailRequested(id));
  }

  protected createMap(): void {
    const name = this.newMapName.trim();
    const robot = this.robotsStore.robots()[0];
    if (!name || !robot) return;
    this.dispatcher.dispatch(mapsPageEvents.createSubmitted({ robotId: robot.id, name }));
    this.newMapName = '';
  }

  protected toggleDrawNoGo(): void {
    this.drawMode.update((m) => (m === 'rect' ? 'none' : 'rect'));
  }

  protected onNoGoDrawn(polygon: GeoPoint[]): void {
    const map = this.mapsStore.selected();
    this.drawMode.set('none');
    if (!map) return;
    this.dispatcher.dispatch(
      mapsPageEvents.addNoGoZone({
        mapId: map.id,
        req: { name: `No-go ${map.noGoZones.length + 1}`, polygon, source: 'Drawn' },
      }),
    );
  }

  protected deleteArea(mapId: string, areaId: string): void {
    this.dispatcher.dispatch(mapsPageEvents.deleteWorkArea({ mapId, areaId }));
  }

  protected deleteNoGo(mapId: string, zoneId: string): void {
    this.dispatcher.dispatch(mapsPageEvents.deleteNoGoZone({ mapId, zoneId }));
  }
}
