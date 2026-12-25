import { getBlockDef } from '../data/catalog';
import { getVoxelsForLayer, parseVoxelKey, voxelKey } from '../data/blueprint';
import { getSharedTextureLibrary, type TextureLibrary } from './textures';
import {
  fitGridToViewport,
  getCellGlyph,
  screenToCell,
  zoomCameraAtPoint,
  type Camera2D,
} from './canvas2dMath';
import type { Dimensions, Facing, ResolvedVoxel } from '../types/blueprint';

const RULER_SIZE = 28;

export interface Canvas2DStateInput {
  dimensions: Dimensions;
  voxels: Map<string, ResolvedVoxel>;
  currentY: number;
  ghost2D: boolean;
  highlightedBlockId: string | null;
  inspectedVoxelKey: string | null;
  editMode: boolean;
}

export interface Canvas2DCallbacks {
  onCellTap: (x: number, z: number) => void;
}

export class Canvas2DController {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private callbacks: Canvas2DCallbacks;
  private textures: TextureLibrary;
  private camera: Camera2D = { offsetX: 16, offsetY: 16, cellSize: 32 };
  private state: Canvas2DStateInput | null = null;
  private fittedForKey = '';
  private resizeObserver: ResizeObserver | null = null;
  private activePointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number; camX: number; camY: number } | null = null;
  private pinchPrevDist = 0;
  private pinchPrevMid: { x: number; y: number } | null = null;
  private lastTapTime = 0;
  private hasMoved = false;
  private rafId = 0;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: Canvas2DCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.textures = getSharedTextureLibrary();

    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.ctx = this.canvas.getContext('2d');
    container.appendChild(this.canvas);

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerCancel);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    }

    this.resize();
  }

  setState(next: Canvas2DStateInput): void {
    this.state = next;
    const dimKey = `${next.dimensions.x}x${next.dimensions.z}`;
    const hasSize = this.container.clientWidth > 1 && this.container.clientHeight > 1;
    if (this.fittedForKey !== dimKey && hasSize) {
      this.fittedForKey = dimKey;
      this.fitToView();
    } else {
      this.scheduleRender();
    }
  }

  fitToView(): void {
    if (!this.state) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    // Reserve bottom breathing space so collapsed materials bar never covers lower rows
    this.camera = fitGridToViewport(
      this.state.dimensions.x,
      this.state.dimensions.z,
      w,
      Math.max(h - 90, 140),
      RULER_SIZE,
    );
    this.scheduleRender();
  }

  resize(): void {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.state && !this.fittedForKey && w > 1 && h > 1) {
      this.fittedForKey = `${this.state.dimensions.x}x${this.state.dimensions.z}`;
      this.fitToView();
    } else {
      this.scheduleRender();
    }
  }

  private scheduleRender(): void {
    if (this.disposed || this.rafId) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      this.render();
    });
  }

  private drawArrow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    size: number,
    facing: Facing,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    const angle =
      facing === 'e' ? Math.PI / 2 : facing === 's' ? Math.PI : facing === 'w' ? -Math.PI / 2 : 0;
    ctx.rotate(angle);
    const s = size * 0.28;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.85, s * 0.65);
    ctx.lineTo(0, s * 0.25);
    ctx.lineTo(-s * 0.85, s * 0.65);
    ctx.closePath();
    ctx.fillStyle = 'rgba(11, 14, 20, 0.72)';
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(11, 14, 20, 0.85)';
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.restore();
  }

  private render(): void {
    const ctx = this.ctx;
    const st = this.state;
    if (!ctx || !st) return;

    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    const { x: gridW, z: gridD } = st.dimensions;
    const { offsetX, offsetY, cellSize } = this.camera;

    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, w, h);

    // Clip grid area outside rulers
    ctx.save();
    ctx.beginPath();
    ctx.rect(RULER_SIZE, RULER_SIZE, w - RULER_SIZE, h - RULER_SIZE);
    ctx.clip();

    const originX = RULER_SIZE + offsetX;
    const originY = RULER_SIZE + offsetY;

    // Grid surface backdrop
    ctx.fillStyle = '#111722';
    ctx.fillRect(originX, originY, gridW * cellSize, gridD * cellSize);

    // 1. Optional ghost underlay for Y - 1
    if (st.ghost2D && st.currentY > 0) {
      const below = getVoxelsForLayer(st.voxels, st.currentY - 1);
      for (const v of below) {
        const px = originX + v.x * cellSize;
        const py = originY + v.z * cellSize;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 2.5, py + 2.5, cellSize - 5, cellSize - 5);
        ctx.restore();
      }
    }

    // 2. Current layer Y voxels
    const currentLayer = getVoxelsForLayer(st.voxels, st.currentY);
    const hasHighlight = st.highlightedBlockId !== null;

    ctx.imageSmoothingEnabled = false;
    for (const v of currentLayer) {
      const def = getBlockDef(v.blockId);
      const glyph = getCellGlyph(def, v.state);
      const px = originX + v.x * cellSize;
      const py = originY + v.z * cellSize;

      const isMatched = hasHighlight && v.blockId === st.highlightedBlockId;
      ctx.save();
      if (hasHighlight && !isMatched) {
        ctx.globalAlpha = 0.28;
      }

      const face = def.texture.topPattern ? 'top' : 'side';
      const tile = this.textures.getFaceCanvas(v.blockId, face);
      const pad = Math.max(1, Math.floor(cellSize * 0.04));

      if (glyph.footprint === 'center') {
        const inset = cellSize * 0.24;
        ctx.drawImage(tile, px + inset, py + inset, cellSize - inset * 2, cellSize - inset * 2);
      } else if (glyph.footprint === 'thin-x') {
        const thin = Math.max(4, cellSize * 0.24);
        ctx.drawImage(tile, px + pad, py + (cellSize - thin) / 2, cellSize - pad * 2, thin);
      } else if (glyph.footprint === 'thin-z') {
        const thin = Math.max(4, cellSize * 0.24);
        ctx.drawImage(tile, px + (cellSize - thin) / 2, py + pad, thin, cellSize - pad * 2);
      } else {
        ctx.drawImage(tile, px + pad, py + pad, cellSize - pad * 2, cellSize - pad * 2);
      }

      // Draw directional arrows / shape badges when cell is large enough
      if (cellSize >= 20) {
        if (glyph.arrow) {
          this.drawArrow(ctx, px + cellSize / 2, py + cellSize / 2, cellSize, glyph.arrow);
        }
        if (glyph.badge) {
          const badgeFont = Math.max(9, Math.floor(cellSize * 0.3));
          ctx.font = `700 ${badgeFont}px -apple-system, sans-serif`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(11, 14, 20, 0.85)';
          ctx.fillText(glyph.badge, px + cellSize - 2, py + 2);
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(glyph.badge, px + cellSize - 3, py + 1);
        }
      }

      ctx.restore();

      // Highlighted material crisp sky-blue frame
      if (isMatched) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = Math.max(2, cellSize * 0.08);
        ctx.strokeRect(px + 1.5, py + 1.5, cellSize - 3, cellSize - 3);
      }
    }

    // 3. Grid lines (stronger every 5 blocks for instant counting!)
    for (let x = 0; x <= gridW; x++) {
      const gx = originX + x * cellSize;
      ctx.beginPath();
      ctx.moveTo(gx, originY);
      ctx.lineTo(gx, originY + gridD * cellSize);
      ctx.strokeStyle = x % 5 === 0 ? 'rgba(148, 163, 184, 0.34)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = x % 5 === 0 ? 1.2 : 1;
      ctx.stroke();
    }
    for (let z = 0; z <= gridD; z++) {
      const gy = originY + z * cellSize;
      ctx.beginPath();
      ctx.moveTo(originX, gy);
      ctx.lineTo(originX + gridW * cellSize, gy);
      ctx.strokeStyle = z % 5 === 0 ? 'rgba(148, 163, 184, 0.34)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = z % 5 === 0 ? 1.2 : 1;
      ctx.stroke();
    }

    // 4. Inspected cell outline
    let inspectedCoords: { x: number; z: number } | null = null;
    if (st.inspectedVoxelKey) {
      const p = parseVoxelKey(st.inspectedVoxelKey);
      if (p.y === st.currentY) {
        inspectedCoords = { x: p.x, z: p.z };
        const px = originX + p.x * cellSize;
        const py = originY + p.z * cellSize;
        ctx.strokeStyle = st.editMode ? '#F59E0B' : '#10B981';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
      }
    }

    ctx.restore();

    // 5. Sticky Border Rulers (1-indexed X across top, Z down left)
    ctx.fillStyle = '#131822';
    ctx.fillRect(0, 0, w, RULER_SIZE);
    ctx.fillRect(0, 0, RULER_SIZE, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, RULER_SIZE + 0.5);
    ctx.lineTo(w, RULER_SIZE + 0.5);
    ctx.moveTo(RULER_SIZE + 0.5, 0);
    ctx.lineTo(RULER_SIZE + 0.5, h);
    ctx.stroke();

    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const labelStep = cellSize < 18 ? 2 : 1;
    for (let x = 0; x < gridW; x += labelStep) {
      const cx = originX + (x + 0.5) * cellSize;
      if (cx < RULER_SIZE || cx > w) continue;
      const active = inspectedCoords?.x === x;
      ctx.fillStyle = active ? '#38BDF8' : '#94A3B8';
      ctx.fillText(String(x + 1), cx, RULER_SIZE / 2);
    }

    for (let z = 0; z < gridD; z += labelStep) {
      const cy = originY + (z + 0.5) * cellSize;
      if (cy < RULER_SIZE || cy > h) continue;
      const active = inspectedCoords?.z === z;
      ctx.fillStyle = active ? '#38BDF8' : '#94A3B8';
      ctx.fillText(String(z + 1), RULER_SIZE / 2, cy);
    }

    // Top-left compass corner (N up)
    ctx.fillStyle = '#1C2333';
    ctx.fillRect(0, 0, RULER_SIZE, RULER_SIZE);
    ctx.fillStyle = '#38BDF8';
    ctx.font = '700 10px -apple-system, sans-serif';
    ctx.fillText('N↑', RULER_SIZE / 2, RULER_SIZE / 2);
  }

  private getLocalPoint(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onPointerDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    const pt = this.getLocalPoint(e);
    this.activePointers.set(e.pointerId, pt);

    if (this.activePointers.size === 1) {
      this.hasMoved = false;
      this.dragStart = {
        x: pt.x,
        y: pt.y,
        camX: this.camera.offsetX,
        camY: this.camera.offsetY,
      };
    } else if (this.activePointers.size === 2) {
      this.hasMoved = true;
      const pts = Array.from(this.activePointers.values());
      this.pinchPrevDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.pinchPrevMid = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.activePointers.has(e.pointerId)) return;
    const pt = this.getLocalPoint(e);
    this.activePointers.set(e.pointerId, pt);

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };

      if (this.pinchPrevDist > 0 && this.pinchPrevMid) {
        const factor = dist / this.pinchPrevDist;
        this.camera = zoomCameraAtPoint(this.camera, factor, mid.x, mid.y, RULER_SIZE);
        this.camera = {
          ...this.camera,
          offsetX: this.camera.offsetX + (mid.x - this.pinchPrevMid.x),
          offsetY: this.camera.offsetY + (mid.y - this.pinchPrevMid.y),
        };
        this.scheduleRender();
      }
      this.pinchPrevDist = dist;
      this.pinchPrevMid = mid;
      return;
    }

    if (this.activePointers.size === 1 && this.dragStart) {
      const dx = pt.x - this.dragStart.x;
      const dy = pt.y - this.dragStart.y;
      if (Math.hypot(dx, dy) > 8) {
        this.hasMoved = true;
      }
      if (this.hasMoved) {
        this.camera = {
          ...this.camera,
          offsetX: this.dragStart.camX + dx,
          offsetY: this.dragStart.camY + dy,
        };
        this.scheduleRender();
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const pt = this.getLocalPoint(e);
    const wasSingle = this.activePointers.size === 1;
    this.activePointers.delete(e.pointerId);

    if (this.activePointers.size < 2) {
      this.pinchPrevDist = 0;
      this.pinchPrevMid = null;
    }

    if (wasSingle && !this.hasMoved && this.state) {
      const now = Date.now();
      if (!this.state.editMode && now - this.lastTapTime < 280) {
        this.lastTapTime = 0;
        this.fitToView();
        return;
      }
      this.lastTapTime = now;

      const cell = screenToCell(
        pt.x,
        pt.y,
        this.camera,
        RULER_SIZE,
        this.state.dimensions.x,
        this.state.dimensions.z,
      );
      if (cell) {
        this.callbacks.onCellTap(cell.x, cell.z);
      }
    }

    if (this.activePointers.size === 0) {
      this.dragStart = null;
    }
  };

  private onPointerCancel = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    this.hasMoved = true;
    if (this.activePointers.size < 2) {
      this.pinchPrevDist = 0;
      this.pinchPrevMid = null;
    }
    if (this.activePointers.size === 0) {
      this.dragStart = null;
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const pt = this.getLocalPoint(e);
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    this.camera = zoomCameraAtPoint(this.camera, factor, pt.x, pt.y, RULER_SIZE);
    this.scheduleRender();
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancel);
    this.canvas.removeEventListener('wheel', this.onWheel);
    if (this.canvas.parentNode === this.container) {
      this.container.removeChild(this.canvas);
    }
  }
}

export { voxelKey };
