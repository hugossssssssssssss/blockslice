import { describe, expect, it } from 'vitest';
import { getBlockDef } from '../../data/catalog';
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
});
