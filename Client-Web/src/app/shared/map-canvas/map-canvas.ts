import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { LandscapeStage } from '../../core/device/landscape-stage';
import { GeoPoint } from '../../core/robot-link/robot-link.models';
import { AppSettingsStore } from '../../features/settings/data-access/app-settings-store';

export interface CanvasArea {
  id: string;
  name: string;
  polygon: GeoPoint[];
  cleanByDefault?: boolean;
  selected?: boolean;
  orderBadge?: number;
}

export interface CanvasChannel {
  id: string;
  name: string;
  polyline: GeoPoint[];
  widthMm: number;
}

export interface CanvasPose {
  x: number;
  y: number;
  theta: number;
}

interface CanvasPalette {
  bg: string;
  grid: string;
  areaFill: string;
  areaStroke: string;
  areaSelectedFill: string;
  areaSelectedStroke: string;
  areaLabel: string;
  areaLabelSelected: string;
  channelBase: string;
  channelDash: string;
  noGoFill: string;
  noGoStroke: string;
  trail: string;
  livePath: string;
  dockBg: string;
  dockFg: string;
  robotBody: string;
  robotRing: string;
  robotAccent: string;
}

const LIGHT_PALETTE: CanvasPalette = {
  bg: '#f3f5f8',
  grid: 'rgba(148, 163, 184, 0.22)',
  areaFill: 'rgba(186, 204, 226, 0.52)',
  areaStroke: '#9aa8ba',
  areaSelectedFill: 'rgba(147, 197, 253, 0.58)',
  areaSelectedStroke: '#f16622',
  areaLabel: '#3d4a5c',
  areaLabelSelected: '#1c2128',
  channelBase: '#98a6b8',
  channelDash: '#ffffff',
  noGoFill: 'rgba(241, 102, 34, 0.18)',
  noGoStroke: '#f16622',
  trail: '#0ea5e9',
  livePath: '#f16622',
  dockBg: '#262a2f',
  dockFg: '#ffffff',
  robotBody: '#2b313a',
  robotRing: '#ffffff',
  robotAccent: '#f16622',
};

const DARK_PALETTE: CanvasPalette = {
  bg: '#131820',
  grid: 'rgba(148, 163, 184, 0.1)',
  areaFill: 'rgba(100, 116, 139, 0.26)',
  areaStroke: '#64748b',
  areaSelectedFill: 'rgba(241, 102, 34, 0.24)',
  areaSelectedStroke: '#ff7a38',
  areaLabel: '#cbd5e1',
  areaLabelSelected: '#f8fafc',
  channelBase: '#475569',
  channelDash: '#cbd5e1',
  noGoFill: 'rgba(255, 122, 56, 0.22)',
  noGoStroke: '#ff7a38',
  trail: '#38bdf8',
  livePath: '#ff7a38',
  dockBg: '#e2e8f0',
  dockFg: '#131820',
  robotBody: '#f8fafc',
  robotRing: '#131820',
  robotAccent: '#ff7a38',
};

/** Part of the screen at each edge where a followed robot should not come: the bars and sticks are there. */
const FOLLOW_MARGIN_X = 0.18;
const FOLLOW_MARGIN_Y = 0.22;
const FOLLOW_EXTRA_MM = 1000;

/** Pixels per millimetre. */
const MIN_SCALE = 0.005;
const MAX_SCALE = 1;
const TAP_MOVE_PX = 8;
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 40;

/**
 * Theme-aware 2D architectural blueprint map canvas (dock at origin, +X forward, +Y left).
 * Renders work areas, numbered sequence badges, no-go zones, dashed transit channels,
 * live recording path, driving trail, and top-down robot pose.
 */
@Component({
  selector: 'irb-map-canvas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block relative w-full touch-none select-none overflow-hidden',
    '[class.h-full]': 'fillHeight()',
    '[class.rounded-2xl]': '!fillHeight()',
    '[class.border]': '!fillHeight()',
    '[class.border-irb-border]': '!fillHeight()',
  },
  template: `
    <canvas
      #canvas
      class="block w-full"
      [class.h-full]="fillHeight()"
      [style.height.px]="fillHeight() ? null : height()"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
      (wheel)="onWheel($event)"
    ></canvas>
  `,
})
export class MapCanvas implements AfterViewInit {
  private readonly settings = inject(AppSettingsStore);
  private readonly stage = inject(LandscapeStage);
  private readonly destroyRef = inject(DestroyRef);

  readonly height = input<number>(300);
  readonly fillHeight = input<boolean>(false);
  readonly workAreas = input<readonly CanvasArea[]>([]);
  readonly noGoZones = input<readonly CanvasArea[]>([]);
  readonly channels = input<readonly CanvasChannel[]>([]);
  readonly livePath = input<readonly GeoPoint[]>([]);
  readonly livePathClosable = input<boolean>(false);
  readonly livePathCloseRadiusMm = input<number>(0);
  readonly followPose = input<boolean>(false);
  readonly trail = input<readonly GeoPoint[]>([]);
  readonly pose = input<CanvasPose | null>(null);
  readonly drawMode = input<'none' | 'rect'>('none');

  readonly areaSelected = output<string>();
  readonly rectDrawn = output<GeoPoint[]>();

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private resizeObserver?: ResizeObserver;
  private scale = 0.08;
  private offsetX = 0;
  private offsetY = 0;
  private initialized = false;
  /** Fingers (or the mouse) that hold the map now, with their last position. */
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private tapping = false;
  private lastTap: { x: number; y: number; time: number } | null = null;
  private startPx = 0;
  private startPy = 0;
  private rectStart: GeoPoint | null = null;
  private rectEnd: GeoPoint | null = null;

  constructor() {
    effect(() => {
      // Trigger redraw whenever reactive data or theme changes.
      this.workAreas();
      this.noGoZones();
      this.channels();
      this.livePath();
      this.livePathClosable();
      this.livePathCloseRadiusMm();
      this.followPose();
      this.trail();
      this.pose();
      this.height();
      this.fillHeight();
      this.settings.isDarkMode();
      if (this.initialized) {
        this.render();
      }
    });
  }

  ngAfterViewInit(): void {
    this.initialized = true;
    this.fitToContent();
    this.render();

    const canvas = this.canvasRef().nativeElement;
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.initialized) {
          this.render();
        }
      });
      this.resizeObserver.observe(canvas);
      this.destroyRef.onDestroy(() => this.resizeObserver?.disconnect());
    }
  }

  recenter(): void {
    this.fitToContent();
    this.render();
  }

  fitToContent(): void {
    const canvas = this.canvasRef().nativeElement;
    const width = canvas.clientWidth || 360;
    const height = this.fillHeight() ? canvas.clientHeight || 360 : this.height();

    const pts: GeoPoint[] = [{ x: 0, y: 0 }];
    for (const a of this.workAreas()) pts.push(...a.polygon);
    for (const z of this.noGoZones()) pts.push(...z.polygon);
    for (const c of this.channels()) pts.push(...c.polyline);
    pts.push(...this.livePath(), ...this.trail());
    const p = this.pose();
    if (p) pts.push({ x: p.x, y: p.y });

    let minX = -1000;
    let maxX = 2000;
    let minY = -1000;
    let maxY = 1500;
    if (pts.length > 1) {
      minX = Math.min(...pts.map((pt) => pt.x));
      maxX = Math.max(...pts.map((pt) => pt.x));
      minY = Math.min(...pts.map((pt) => pt.y));
      maxY = Math.max(...pts.map((pt) => pt.y));
    }

    const spanX = Math.max(1200, maxX - minX + 900);
    const spanY = Math.max(1200, maxY - minY + 900);
    this.scale = Math.min(width / spanX, height / spanY);
    this.offsetX = width / 2 - ((minX + maxX) / 2) * this.scale;
    this.offsetY = height / 2 + ((minY + maxY) / 2) * this.scale;
  }

  protected onPointerDown(event: PointerEvent): void {
    const pt = this.localPoint(event);
    this.tryCapture(event.pointerId);
    if (this.drawMode() === 'rect') {
      this.rectStart = this.screenToWorld(pt.x, pt.y);
      this.rectEnd = this.rectStart;
      return;
    }
    if (event.isPrimary) {
      // A first finger, so an older one that never reported its end (for example a phone call) is gone.
      this.fingers.clear();
    }
    this.fingers.set(event.pointerId, pt);
    if (this.fingers.size === 1) {
      this.startPx = pt.x;
      this.startPy = pt.y;
      this.tapping = true;
    } else {
      this.tapping = false;
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    const pt = this.localPoint(event);
    if (this.drawMode() === 'rect' && this.rectStart) {
      this.rectEnd = this.screenToWorld(pt.x, pt.y);
      this.render();
      return;
    }
    if (!this.fingers.has(event.pointerId)) {
      return;
    }
    const before = this.grip();
    this.fingers.set(event.pointerId, pt);
    const after = this.grip();
    if (Math.hypot(pt.x - this.startPx, pt.y - this.startPy) >= TAP_MOVE_PX) {
      this.tapping = false;
    }
    this.offsetX += after.x - before.x;
    this.offsetY += after.y - before.y;
    if (before.spread > 0 && after.spread > 0) {
      this.zoomAt(after.x, after.y, after.spread / before.spread);
    }
    this.render();
  }

  protected onPointerUp(event: PointerEvent): void {
    const pt = this.localPoint(event);
    if (this.drawMode() === 'rect' && this.rectStart && this.rectEnd) {
      const a = this.rectStart;
      const b = this.rectEnd;
      this.rectStart = null;
      this.rectEnd = null;
      if (Math.abs(a.x - b.x) >= 100 && Math.abs(a.y - b.y) >= 100) {
        this.rectDrawn.emit([
          { x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)) },
          { x: Math.round(Math.max(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)) },
          { x: Math.round(Math.max(a.x, b.x)), y: Math.round(Math.max(a.y, b.y)) },
          { x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.max(a.y, b.y)) },
        ]);
      }
      this.render();
      return;
    }

    if (!this.fingers.delete(event.pointerId) || !this.tapping || event.type === 'pointercancel') {
      return;
    }
    this.tapping = false;
    this.onTap(pt, event.timeStamp);
  }

  private onTap(pt: { x: number; y: number }, time: number): void {
    const previous = this.lastTap;
    this.lastTap = { ...pt, time };
    const world = this.screenToWorld(pt.x, pt.y);
    const area = this.workAreas().find((a) => this.pointInPoly(world, a.polygon));
    if (area) {
      // The second tap of a double tap also counts, which undoes the choice of the first one.
      this.areaSelected.emit(area.id);
    }
    if (
      previous &&
      time - previous.time < DOUBLE_TAP_MS &&
      Math.hypot(pt.x - previous.x, pt.y - previous.y) < DOUBLE_TAP_PX
    ) {
      this.lastTap = null;
      this.recenter();
    }
  }

  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    const pt = this.stage.localPoint(event as unknown as PointerEvent, this.canvasRef().nativeElement);
    this.zoomAt(pt.x, pt.y, event.deltaY < 0 ? 1.15 : 0.87);
    this.render();
  }

  /** Middle of the fingers on the map, and how far the first two are apart. */
  private grip(): { x: number; y: number; spread: number } {
    const [a, b] = [...this.fingers.values()];
    return b
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) }
      : { ...a, spread: 0 };
  }

  /** Keeps the spot under the fingers or the mouse in place while zooming. */
  private zoomAt(x: number, y: number, factor: number): void {
    const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, this.scale * factor));
    this.offsetX = x - ((x - this.offsetX) * scale) / this.scale;
    this.offsetY = y - ((y - this.offsetY) * scale) / this.scale;
    this.scale = scale;
  }

  /** Zooms out when the robot drives towards the edge, so the whole recorded path stays visible. */
  private keepRobotInView(width: number, height: number): void {
    const pose = this.pose();
    if (!pose) {
      return;
    }
    const robot = this.worldToScreen(pose.x, pose.y);
    const marginX = width * FOLLOW_MARGIN_X;
    const marginY = height * FOLLOW_MARGIN_Y;
    if (robot.x >= marginX && robot.x <= width - marginX && robot.y >= marginY && robot.y <= height - marginY) {
      return;
    }
    const xs = [pose.x, ...this.livePath().map((pt) => pt.x)];
    const ys = [pose.y, ...this.livePath().map((pt) => pt.y)];
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // A little extra room, otherwise the map would jump again at the next centimetre.
    const fitX = (width - 2 * marginX) / (maxX - minX + FOLLOW_EXTRA_MM);
    const fitY = (height - 2 * marginY) / (maxY - minY + FOLLOW_EXTRA_MM);
    this.scale = Math.min(this.scale, fitX, fitY);
    this.offsetX = width / 2 - ((minX + maxX) / 2) * this.scale;
    this.offsetY = height / 2 + ((minY + maxY) / 2) * this.scale;
  }

  private render(): void {
    const canvas = this.canvasRef().nativeElement;
    const width = canvas.clientWidth || 360;
    const height = this.fillHeight() ? canvas.clientHeight || 360 : this.height();
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('app-dark');
    const pal = isDark ? DARK_PALETTE : LIGHT_PALETTE;

    if (this.followPose() && this.fingers.size === 0) {
      this.keepRobotInView(width, height);
    }

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle 1 m architectural blueprint grid
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    const stepPx = 1000 * this.scale;
    if (stepPx >= 14) {
      for (let x = ((this.offsetX % stepPx) + stepPx) % stepPx; x < width; x += stepPx) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = ((this.offsetY % stepPx) + stepPx) % stepPx; y < height; y += stepPx) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    }

    // Work areas (semi-transparent fills so overlapping zones show clearly)
    for (const area of this.workAreas()) {
      if (area.polygon.length < 3) continue;
      ctx.save();
      ctx.lineJoin = 'round';
      this.tracePoly(ctx, area.polygon);
      ctx.fillStyle = area.selected ? pal.areaSelectedFill : pal.areaFill;
      ctx.fill();
      ctx.strokeStyle = area.selected ? pal.areaSelectedStroke : pal.areaStroke;
      ctx.lineWidth = area.selected ? 2.5 : 1.75;
      ctx.stroke();
      ctx.restore();

      const cx = area.polygon.reduce((s, p) => s + p.x, 0) / area.polygon.length;
      const cy = area.polygon.reduce((s, p) => s + p.y, 0) / area.polygon.length;
      const labelPos = this.worldToScreen(cx, cy);

      if (area.orderBadge !== undefined) {
        ctx.fillStyle = pal.robotAccent;
        ctx.beginPath();
        ctx.arc(labelPos.x, labelPos.y - 14, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(area.orderBadge), labelPos.x, labelPos.y - 13.5);
        ctx.textBaseline = 'alphabetic';
      }

      ctx.fillStyle = area.selected ? pal.areaLabelSelected : pal.areaLabel;
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(area.name, labelPos.x, area.orderBadge !== undefined ? labelPos.y + 10 : labelPos.y + 4);
    }

    // Transit paths / channels (drawn above work areas so overlapping paths remain visible)
    for (const ch of this.channels()) {
      if (ch.polyline.length < 2) continue;
      const roadW = Math.max(8, ch.widthMm * this.scale * 0.65);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = pal.channelBase;
      ctx.lineWidth = roadW;
      this.traceLine(ctx, ch.polyline);
      ctx.stroke();

      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = pal.channelDash;
      ctx.lineWidth = 1.5;
      this.traceLine(ctx, ch.polyline);
      ctx.stroke();
      ctx.restore();
    }

    // No-go / forbidden areas
    for (const z of this.noGoZones()) {
      if (z.polygon.length < 3) continue;
      ctx.save();
      ctx.lineJoin = 'round';
      this.tracePoly(ctx, z.polygon);
      ctx.fillStyle = pal.noGoFill;
      ctx.fill();
      ctx.strokeStyle = pal.noGoStroke;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      if (z.name) {
        const cx = z.polygon.reduce((s, p) => s + p.x, 0) / z.polygon.length;
        const cy = z.polygon.reduce((s, p) => s + p.y, 0) / z.polygon.length;
        const labelPos = this.worldToScreen(cx, cy);
        ctx.fillStyle = pal.noGoStroke;
        ctx.font = '600 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(z.name, labelPos.x, labelPos.y + 4);
      }
    }

    // Driving / cleaning trail
    const trail = this.trail();
    if (trail.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = pal.trail;
      ctx.lineWidth = 3;
      this.traceLine(ctx, trail);
      ctx.stroke();
      ctx.restore();
    }

    // Live mapping recording path
    const live = this.livePath();
    if (live.length >= 1) {
      const closable = this.livePathClosable();
      const closeRadiusMm = this.livePathCloseRadiusMm();
      const isClosedShape = closeRadiusMm > 0;
      const strokeColor = closable ? (isDark ? '#34d399' : '#10b981') : pal.livePath;
      const fillColor = closable
        ? isDark
          ? 'rgba(52, 211, 153, 0.2)'
          : 'rgba(16, 185, 129, 0.16)'
        : isDark
          ? 'rgba(255, 122, 56, 0.12)'
          : 'rgba(241, 102, 34, 0.1)';

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (isClosedShape && live.length >= 3) {
        this.tracePoly(ctx, live);
        ctx.fillStyle = fillColor;
        ctx.fill();
      }

      if (live.length >= 2) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 4;
        this.traceLine(ctx, live);
        ctx.stroke();

        if (closable && isClosedShape) {
          const firstPt = this.worldToScreen(live[0].x, live[0].y);
          const lastPt = this.worldToScreen(live[live.length - 1].x, live[live.length - 1].y);
          ctx.save();
          ctx.setLineDash([7, 6]);
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(lastPt.x, lastPt.y);
          ctx.lineTo(firstPt.x, firstPt.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      const startPt = this.worldToScreen(live[0].x, live[0].y);
      if (isClosedShape) {
        const radiusPx = Math.max(12, closeRadiusMm * this.scale);
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(startPt.x, startPt.y, radiusPx, 0, Math.PI * 2);
        if (closable) {
          ctx.fillStyle = fillColor;
          ctx.fill();
        }
        ctx.stroke();
        ctx.restore();
      }

      // Start point anchor dot (shown for closed zones and driven paths)
      ctx.fillStyle = pal.robotRing;
      ctx.beginPath();
      ctx.arc(startPt.x, startPt.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(startPt.x, startPt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // Active rectangle preview
    if (this.rectStart && this.rectEnd) {
      this.tracePoly(ctx, [
        { x: this.rectStart.x, y: this.rectStart.y },
        { x: this.rectEnd.x, y: this.rectStart.y },
        { x: this.rectEnd.x, y: this.rectEnd.y },
        { x: this.rectStart.x, y: this.rectEnd.y },
      ]);
      ctx.fillStyle = pal.noGoFill;
      ctx.fill();
      ctx.strokeStyle = pal.noGoStroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Dock badge at (0,0) with lightning bolt
    const dock = this.worldToScreen(0, 0);
    ctx.fillStyle = pal.dockBg;
    ctx.beginPath();
    ctx.arc(dock.x, dock.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.dockFg;
    ctx.beginPath();
    ctx.moveTo(dock.x + 1, dock.y - 5.5);
    ctx.lineTo(dock.x - 3.5, dock.y + 0.5);
    ctx.lineTo(dock.x, dock.y + 0.5);
    ctx.lineTo(dock.x - 1, dock.y + 5.5);
    ctx.lineTo(dock.x + 3.5, dock.y - 0.5);
    ctx.lineTo(dock.x, dock.y - 0.5);
    ctx.closePath();
    ctx.fill();

    // Top-down robot glyph with orange front bumper accent
    const p = this.pose();
    if (p) {
      const rp = this.worldToScreen(p.x, p.y);
      const r = Math.max(10, Math.min(18, 175 * this.scale));
      ctx.save();
      ctx.translate(rp.x, rp.y);
      ctx.rotate(-p.theta);

      ctx.fillStyle = pal.robotRing;
      ctx.beginPath();
      ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = pal.robotBody;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Front bumper arc
      ctx.strokeStyle = pal.robotAccent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r - 1.5, -0.75, 0.75);
      ctx.stroke();

      // Heading dot
      ctx.fillStyle = pal.robotAccent;
      ctx.beginPath();
      ctx.arc(r * 0.42, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private tryCapture(pointerId: number): void {
    try {
      this.canvasRef().nativeElement.setPointerCapture(pointerId);
    } catch {
      // Ignore unsupported synthetic pointer capture.
    }
  }

  private tracePoly(ctx: CanvasRenderingContext2D, poly: readonly GeoPoint[]): void {
    ctx.beginPath();
    const first = this.worldToScreen(poly[0].x, poly[0].y);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < poly.length; i++) {
      const s = this.worldToScreen(poly[i].x, poly[i].y);
      ctx.lineTo(s.x, s.y);
    }
    ctx.closePath();
  }

  private traceLine(ctx: CanvasRenderingContext2D, pts: readonly GeoPoint[]): void {
    ctx.beginPath();
    const first = this.worldToScreen(pts[0].x, pts[0].y);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < pts.length; i++) {
      const s = this.worldToScreen(pts[i].x, pts[i].y);
      ctx.lineTo(s.x, s.y);
    }
  }

  private worldToScreen(x: number, y: number): { x: number; y: number } {
    return { x: this.offsetX + x * this.scale, y: this.offsetY - y * this.scale };
  }

  private screenToWorld(sx: number, sy: number): GeoPoint {
    return { x: (sx - this.offsetX) / this.scale, y: -(sy - this.offsetY) / this.scale };
  }

  private localPoint(event: PointerEvent): { x: number; y: number } {
    return this.stage.localPoint(event, this.canvasRef().nativeElement);
  }

  private pointInPoly(p: GeoPoint, poly: readonly GeoPoint[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
        inside = !inside;
      }
    }
    return inside;
  }
}
