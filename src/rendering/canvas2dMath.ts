import type { BlockDef, Facing, VoxelState } from '../types/blueprint';

export interface Camera2D {
  offsetX: number;
  offsetY: number;
  cellSize: number;
}

export interface CellGlyph {
  arrow?: Facing;
  badge?: string;
  footprint: 'full' | 'thin-x' | 'thin-z' | 'center';
}

export const MIN_CELL_SIZE = 14;
export const MAX_CELL_SIZE = 96;

export function clampCellSize(size: number): number {
  return Math.max(MIN_CELL_SIZE, Math.min(MAX_CELL_SIZE, size));
}

export function fitGridToViewport(
  gridW: number,
  gridD: number,
  viewW: number,
  viewH: number,
  rulerSize: number,
): Camera2D {
  const availW = Math.max(viewW - rulerSize - 24, 40);
  const availH = Math.max(viewH - rulerSize - 24, 40);
  const raw = Math.min(availW / Math.max(gridW, 1), availH / Math.max(gridD, 1));
  const cellSize = clampCellSize(raw);
  const totalW = gridW * cellSize;
  const totalH = gridD * cellSize;
  return {
    cellSize,
    offsetX: (viewW - rulerSize - totalW) / 2,
    offsetY: (viewH - rulerSize - totalH) / 2,
  };
}

export function screenToCell(
  screenX: number,
  screenY: number,
  cam: Camera2D,
  rulerSize: number,
  gridW: number,
  gridD: number,
): { x: number; z: number } | null {
  if (screenX < rulerSize || screenY < rulerSize) return null;
  const x = Math.floor((screenX - rulerSize - cam.offsetX) / cam.cellSize);
  const z = Math.floor((screenY - rulerSize - cam.offsetY) / cam.cellSize);
  if (x < 0 || z < 0 || x >= gridW || z >= gridD) return null;
  return { x, z };
}

export function zoomCameraAtPoint(
  cam: Camera2D,
  factor: number,
  focalX: number,
  focalY: number,
  rulerSize: number,
): Camera2D {
  const nextSize = clampCellSize(cam.cellSize * factor);
  const worldX = (focalX - rulerSize - cam.offsetX) / cam.cellSize;
  const worldY = (focalY - rulerSize - cam.offsetY) / cam.cellSize;
  return {
    cellSize: nextSize,
    offsetX: focalX - rulerSize - worldX * nextSize,
    offsetY: focalY - rulerSize - worldY * nextSize,
  };
}

export function getCellGlyph(def: BlockDef, state?: VoxelState): CellGlyph {
  switch (def.shape) {
    case 'stairs': {
      const arrow = state?.facing ?? 'n';
      const badge = state?.half === 'top' ? '⌃' : undefined;
      return badge ? { arrow, badge, footprint: 'full' } : { arrow, footprint: 'full' };
    }
    case 'slab': {
      const half = state?.half ?? 'bottom';
      const badge = half === 'top' ? '▀' : half === 'double' ? '=' : '▄';
      return { badge, footprint: 'full' };
    }
    case 'pillar': {
      if (state?.axis === 'x') return { badge: '↔', footprint: 'full' };
      if (state?.axis === 'z') return { badge: '↕', footprint: 'full' };
      return { footprint: 'full' };
    }
    case 'door': {
      const f = state?.facing ?? 'n';
      const footprint = f === 'e' || f === 'w' ? 'thin-z' : 'thin-x';
      return { arrow: f, footprint };
    }
    case 'fence_gate': {
      const f = state?.facing ?? 'n';
      const footprint = f === 'e' || f === 'w' ? 'thin-z' : 'thin-x';
      return { footprint };
    }
    case 'trapdoor': {
      const badge = state?.half === 'top' ? '▀' : '▄';
      return { badge, footprint: 'full' };
    }
    case 'fence':
    case 'wall':
    case 'lantern':
    case 'torch':
    case 'cross':
      return { footprint: 'center' };
    case 'pane':
      return { footprint: 'thin-x' };
    case 'bed':
      return { arrow: state?.facing ?? 'n', footprint: 'full' };
    default:
      return { footprint: 'full' };
  }
}
