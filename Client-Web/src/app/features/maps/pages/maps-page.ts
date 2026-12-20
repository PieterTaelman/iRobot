import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { GeoPoint } from '../../../core/robot-link/robot-link.models';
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
        <a routerLink="/map/wizard" class="irb-btn-primary min-h-12 px-4 text-sm">Mapping Wizard</a>
      </div>

      <div class="irb-card flex gap-2">
        <label for="new-map-name" class="sr-only">New map name</label>
        <input
          id="new-map-name"
          type="text"
          [(ngModel)]="newMapName"
          placeholder="New map name"
          class="min-h-12 flex-1 rounded-xl border border-irb-border bg-irb-subtle/50 px-3 text-sm text-irb-text"
        />
        <button type="button" class="irb-btn-charcoal min-h-12 px-5 text-sm" (click)="createMap()">Create</button>
      </div>

      @if (mapsStore.maps().length > 0) {
        <div class="flex flex-wrap gap-2">
          @for (m of mapsStore.maps(); track m.id) {
            <button
              type="button"
              class="irb-touch min-h-10 cursor-pointer rounded-full border px-4 text-xs font-semibold transition-colors"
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
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-irb-muted">
            {{ map.workAreas.length }} areas · {{ map.noGoZones.length }} no-go · {{ map.channels.length }} channels
          </span>
          <button
            type="button"
            class="irb-touch min-h-10 cursor-pointer rounded-full border px-3.5 text-xs font-bold transition-colors"
            [class.border-irb-accent]="drawMode() === 'rect'"
            [class.bg-irb-accent-soft]="drawMode() === 'rect'"
            [class.text-irb-accent]="drawMode() === 'rect'"
            [class.border-irb-border]="drawMode() !== 'rect'"
            [class.bg-irb-panel]="drawMode() !== 'rect'"
            [class.text-irb-text]="drawMode() !== 'rect'"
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
                <div class="text-sm font-bold text-irb-accent">No-go: {{ z.name }}</div>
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
    this.dispatcher.dispatch(mapsPageEvents.loadRequested(undefined));
  }

  protected selectMap(id: string): void {
    this.dispatcher.dispatch(mapsPageEvents.detailRequested(id));
  }

  protected createMap(): void {
    const name = this.newMapName.trim();
    const robot = this.session.activeRobot();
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
