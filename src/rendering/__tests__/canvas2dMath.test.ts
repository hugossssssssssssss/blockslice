import { describe, expect, it, vi } from 'vitest';
import { getBlockDef } from '../../data/catalog';
import { Canvas2DController } from '../Canvas2DController';
import {
  fitGridToViewport,
  getCellGlyph,
  screenToCell,
  zoomCameraAtPoint,
} from '../canvas2dMath';

describe('canvas2dMath', () => {
  it('fits and centers grid cleanly inside non-ruler viewport', () => {
    const cam = fitGridToViewport(11, 11, 390, 500, 28);
    expect(cam.cellSize).toBeGreaterThanOrEqual(14);
    expect(cam.cellSize).toBeLessThanOrEqual(96);
    const totalW = 11 * cam.cellSize;
    expect(cam.offsetX).toBeCloseTo((390 - 28 - totalW) / 2, 1);
  });

  it('maps screen points to grid cells and ignores rulers or out-of-bounds areas', () => {
    const cam = { offsetX: 10, offsetY: 20, cellSize: 30 };
    expect(screenToCell(10, 50, cam, 28, 11, 11)).toBeNull(); // inside left ruler
    expect(screenToCell(50, 10, cam, 28, 11, 11)).toBeNull(); // inside top ruler
    expect(screenToCell(28 + 10 + 15, 28 + 20 + 15, cam, 28, 11, 11)).toEqual({ x: 0, z: 0 });
    expect(screenToCell(28 + 10 + 65, 28 + 20 + 95, cam, 28, 11, 11)).toEqual({ x: 2, z: 3 });
    expect(screenToCell(28 + 10 + 11 * 30 + 5, 28 + 20 + 5, cam, 28, 11, 11)).toBeNull();
  });

  it('preserves world focal anchor on zoom and clamps cellSize to [14, 96]', () => {
    const start = { offsetX: 20, offsetY: 30, cellSize: 32 };
    const focalX = 180;
    const focalY = 220;
    const worldBeforeX = (focalX - 28 - start.offsetX) / start.cellSize;
    const worldBeforeY = (focalY - 28 - start.offsetY) / start.cellSize;

    const zoomed = zoomCameraAtPoint(start, 1.5, focalX, focalY, 28);
    const worldAfterX = (focalX - 28 - zoomed.offsetX) / zoomed.cellSize;
    const worldAfterY = (focalY - 28 - zoomed.offsetY) / zoomed.cellSize;

    expect(worldAfterX).toBeCloseTo(worldBeforeX, 6);
    expect(worldAfterY).toBeCloseTo(worldBeforeY, 6);

    expect(zoomCameraAtPoint(start, 10, focalX, focalY, 28).cellSize).toBe(96);
    expect(zoomCameraAtPoint(start, 0.05, focalX, focalY, 28).cellSize).toBe(14);
  });

  it('derives accurate directional arrows, badges, and footprints for special Minecraft shapes', () => {
    expect(
      getCellGlyph(getBlockDef('minecraft:spruce_stairs'), { facing: 'n', half: 'top' }),
    ).toEqual({ arrow: 'n', badge: '⌃', footprint: 'full' });

    expect(getCellGlyph(getBlockDef('minecraft:spruce_slab'), { half: 'top' })).toEqual({
      badge: '▀',
      footprint: 'full',
    });
    expect(getCellGlyph(getBlockDef('minecraft:spruce_slab'), { half: 'bottom' })).toEqual({
      badge: '▄',
      footprint: 'full',
    });
    expect(getCellGlyph(getBlockDef('minecraft:spruce_slab'), { half: 'double' })).toEqual({
      badge: '=',
      footprint: 'full',
    });

    expect(getCellGlyph(getBlockDef('minecraft:oak_log'), { axis: 'x' })).toEqual({
      badge: '↔',
      footprint: 'full',
    });
    expect(getCellGlyph(getBlockDef('minecraft:oak_log'), { axis: 'z' })).toEqual({
      badge: '↕',
      footprint: 'full',
    });
  });

  it('Canvas2DController does not fire onCellTap on pointercancel (Issue #8)', () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 390 });
    Object.defineProperty(container, 'clientHeight', { value: 500 });
    document.body.appendChild(container);
    const onCellTap = vi.fn();
    const ctrl = new Canvas2DController(container, { onCellTap });
    ctrl.setState({
      dimensions: { x: 10, y: 5, z: 10 },
      voxels: new Map(),
      currentY: 0,
      ghost2D: true,
      highlightedBlockId: null,
      inspectedVoxelKey: null,
      editMode: true,
    });
    const canvas = container.querySelector('canvas')!;
    canvas.setPointerCapture = vi.fn();
    canvas.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 390,
      height: 500,
      right: 390,
      bottom: 500,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    const down = new Event('pointerdown') as PointerEvent;
    Object.defineProperties(down, {
      pointerId: { value: 1 },
      clientX: { value: 150 },
      clientY: { value: 150 },
    });
    canvas.dispatchEvent(down);

    const cancel = new Event('pointercancel') as PointerEvent;
    Object.defineProperties(cancel, {
      pointerId: { value: 1 },
      clientX: { value: 150 },
      clientY: { value: 150 },
    });
    canvas.dispatchEvent(cancel);

    expect(onCellTap).not.toHaveBeenCalled();
    ctrl.dispose();
    container.remove();
  });
});
