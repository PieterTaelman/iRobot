import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { GeoPoint } from '../../core/robot-link/robot-link.models';

export interface CanvasArea {
  id: string;
  name: string;
  polygon: GeoPoint[];
  cleanByDefault?: boolean;
  selected?: boolean;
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

/**
 * Interactive 2D map canvas (dock at origin, +X forward, +Y left).
 * Renders work areas (green), no-go zones (red hatched), channels (dashed amber),
 * live recording path, cleaning trail, and robot pose. Supports pan/zoom and touch
 * rectangle drawing for new no-go zones.
 */
@Component({
  selector: 'irb-map-canvas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'block relative w-full touch-none select-none overflow-hidden rounded-xl border border-irb-border bg-slate-950',
  },
  template: `
    <canvas
      #canvas
      class="block h-full w-full"
      [style.height.px]="height()"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (wheel)="onWheel($event)"
    ></canvas>
  `,
})
export class MapCanvas implements AfterViewInit {
  readonly height = input<number>(300);
  readonly workAreas = input<readonly CanvasArea[]>([]);
  readonly noGoZones = input<readonly CanvasArea[]>([]);
  readonly channels = input<readonly CanvasChannel[]>([]);
  readonly livePath = input<readonly GeoPoint[]>([]);
  readonly trail = input<readonly GeoPoint[]>([]);
  readonly pose = input<CanvasPose | null>(null);
  readonly drawMode = input<'none' | 'rect'>('none');

  readonly areaSelected = output<string>();
  readonly rectDrawn = output<GeoPoint[]>();

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private scale = 0.08; // pixels per mm
  private offsetX = 0;
  private offsetY = 0;
  private initialized = false;
  private dragging = false;
  private lastPx = 0;
  private lastPy = 0;
  private rectStart: GeoPoint | null = null;
  private rectEnd: GeoPoint | null = null;

  constructor() {
    effect(() => {
      // Trigger redraw whenever any reactive input changes.
      this.workAreas();
      this.noGoZones();
      this.channels();
      this.livePath();
      this.trail();
      this.pose();
      this.height();
      if (this.initialized) {
        this.render();
      }
    });
  }

  ngAfterViewInit(): void {
    this.initialized = true;
    this.fitToContent();
    this.render();
  }

  fitToContent(): void {
    const canvas = this.canvasRef().nativeElement;
    const width = canvas.clientWidth || 360;
    const height = this.height();

    const pts: GeoPoint[] = [{ x: 0, y: 0 }];
    for (const a of this.workAreas()) pts.push(...a.polygon);
    for (const z of this.noGoZones()) pts.push(...z.polygon);
    for (const c of this.channels()) pts.push(...c.polyline);
    pts.push(...this.livePath(), ...this.trail());

    let minX = -1000;
    let maxX = 2000;
    let minY = -1000;
    let maxY = 1500;
    if (pts.length > 1) {
      minX = Math.min(...pts.map((p) => p.x));
      maxX = Math.max(...pts.map((p) => p.x));
      minY = Math.min(...pts.map((p) => p.y));
      maxY = Math.max(...pts.map((p) => p.y));
    }

    const spanX = Math.max(1000, maxX - minX + 800);
    const spanY = Math.max(1000, maxY - minY + 800);
    this.scale = Math.min(width / spanX, height / spanY);
    this.offsetX = width / 2 - ((minX + maxX) / 2) * this.scale;
    this.offsetY = height / 2 + ((minY + maxY) / 2) * this.scale;
  }

  protected onPointerDown(event: PointerEvent): void {
    const pt = this.localPoint(event);
    if (this.drawMode() === 'rect') {
      this.rectStart = this.screenToWorld(pt.x, pt.y);
      this.rectEnd = this.rectStart;
      this.canvasRef().nativeElement.setPointerCapture(event.pointerId);
      return;
    }
    this.dragging = true;
    this.lastPx = pt.x;
    this.lastPy = pt.y;
    this.canvasRef().nativeElement.setPointerCapture(event.pointerId);
  }

  protected onPointerMove(event: PointerEvent): void {
    const pt = this.localPoint(event);
    if (this.drawMode() === 'rect' && this.rectStart) {
      this.rectEnd = this.screenToWorld(pt.x, pt.y);
      this.render();
      return;
    }
    if (!this.dragging) {
      return;
    }
    this.offsetX += pt.x - this.lastPx;
    this.offsetY += pt.y - this.lastPy;
    this.lastPx = pt.x;
    this.lastPy = pt.y;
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

    const moved = Math.hypot(pt.x - this.lastPx, pt.y - this.lastPy);
    this.dragging = false;
    if (moved < 5) {
      const world = this.screenToWorld(pt.x, pt.y);
      for (const area of this.workAreas()) {
        if (this.pointInPoly(world, area.polygon)) {
          this.areaSelected.emit(area.id);
          return;
        }
      }
    }
  }

  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.15 : 0.87;
    this.scale = Math.max(0.01, Math.min(1.0, this.scale * factor));
    this.render();
  }

  private render(): void {
    const canvas = this.canvasRef().nativeElement;
    const width = canvas.clientWidth || 360;
    const height = this.height();
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);

    // Subtle 1 m grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    const stepPx = 1000 * this.scale;
    if (stepPx >= 12) {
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

    // Work areas (green)
    for (const area of this.workAreas()) {
      if (area.polygon.length < 3) continue;
      this.tracePoly(ctx, area.polygon);
      ctx.fillStyle = area.selected ? 'rgba(34, 197, 94, 0.36)' : 'rgba(34, 197, 94, 0.2)';
      ctx.fill();
      ctx.strokeStyle = area.selected ? '#4ade80' : '#22c55e';
      ctx.lineWidth = area.selected ? 2.5 : 1.5;
      ctx.stroke();

      const cx = area.polygon.reduce((s, p) => s + p.x, 0) / area.polygon.length;
      const cy = area.polygon.reduce((s, p) => s + p.y, 0) / area.polygon.length;
      const labelPos = this.worldToScreen(cx, cy);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(area.name, labelPos.x, labelPos.y);
    }

    // Channels (dashed amber)
    for (const ch of this.channels()) {
      if (ch.polyline.length < 2) continue;
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(2, ch.widthMm * this.scale * 0.4);
      this.traceLine(ctx, ch.polyline);
      ctx.stroke();
      ctx.restore();
    }

    // No-go zones (red)
    for (const z of this.noGoZones()) {
      if (z.polygon.length < 3) continue;
      this.tracePoly(ctx, z.polygon);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
      ctx.fill();
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Cleaning trail
    const trail = this.trail();
    if (trail.length >= 2) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      this.traceLine(ctx, trail);
      ctx.stroke();
    }

    // Live recording path
    const live = this.livePath();
    if (live.length >= 2) {
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 3;
      this.traceLine(ctx, live);
      ctx.stroke();
    }

    // Active rectangle preview
    if (this.rectStart && this.rectEnd) {
      this.tracePoly(ctx, [
        { x: this.rectStart.x, y: this.rectStart.y },
        { x: this.rectEnd.x, y: this.rectStart.y },
        { x: this.rectEnd.x, y: this.rectEnd.y },
        { x: this.rectStart.x, y: this.rectEnd.y },
      ]);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Dock at (0,0)
    const dock = this.worldToScreen(0, 0);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(dock.x, dock.y, 6, 0, Math.PI * 2);
    ctx.fill();

    // Robot pose
    const p = this.pose();
    if (p) {
      const rp = this.worldToScreen(p.x, p.y);
      ctx.save();
      ctx.translate(rp.x, rp.y);
      ctx.rotate(-p.theta);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(7, 175 * this.scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.max(10, 190 * this.scale), 0);
      ctx.stroke();
      ctx.restore();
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
    const rect = this.canvasRef().nativeElement.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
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
