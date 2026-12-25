import { beforeEach, describe, expect, it } from 'vitest';
import { useBuildStore } from '../useBuildStore';
import { saveLocalOverride } from '../../data/storage';
import { voxelKey } from '../../data/blueprint';
import type { Blueprint } from '../../types/blueprint';

const SAMPLE_BP: Blueprint = {
  schemaVersion: 1,
  id: 'cabin',
  slug: 'cabin',
  title: 'Cabin',
  version: 1,
  createdAt: '2026-12-25T20:00:00Z',
  dimensions: { x: 5, y: 4, z: 5 },
  referenceImages: ['builds/images/cabin-1.webp'],
  palette: ['minecraft:oak_planks', 'minecraft:spruce_stairs', 'minecraft:oak_log'],
  voxels: [
    [0, 0, 0, 0],
    [1, 0, 0, 1, { facing: 'n', half: 'top' }],
    [2, 0, 0, 2, { axis: 'y' }],
  ],
};

describe('useBuildStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useBuildStore.getState().resetStore();
  });

  it('prevents accidental edits while editMode is false', () => {
    useBuildStore.getState().loadBuild(SAMPLE_BP);
    expect(useBuildStore.getState().editMode).toBe(false);
    useBuildStore.getState().setActiveBrush('minecraft:cobblestone');
    useBuildStore.getState().applyCellEdit(4, 4);
    expect(useBuildStore.getState().voxels.has(voxelKey(4, 0, 4))).toBe(false);
  });

  it('normalizes states properly during global material swaps and supports atomic undo', () => {
    useBuildStore.getState().loadBuild(SAMPLE_BP);
    useBuildStore.getState().setEditMode(true);

    // Stairs -> Stairs preserves facing + half
    useBuildStore.getState().swapMaterialGlobal('minecraft:spruce_stairs', 'minecraft:oak_stairs');
    const swappedStair = useBuildStore.getState().voxels.get(voxelKey(1, 0, 0));
    expect(swappedStair?.blockId).toBe('minecraft:oak_stairs');
    expect(swappedStair?.state).toEqual({ facing: 'n', half: 'top' });

    // Stairs -> Planks strips facing + half
    useBuildStore.getState().swapMaterialGlobal('minecraft:oak_stairs', 'minecraft:birch_planks');
    const nowPlank = useBuildStore.getState().voxels.get(voxelKey(1, 0, 0));
    expect(nowPlank?.blockId).toBe('minecraft:birch_planks');
    expect(nowPlank?.state).toBeUndefined();

    // Planks -> Slab initializes { half: 'bottom' }
    useBuildStore.getState().swapMaterialGlobal('minecraft:oak_planks', 'minecraft:spruce_slab');
    const nowSlab = useBuildStore.getState().voxels.get(voxelKey(0, 0, 0));
    expect(nowSlab?.blockId).toBe('minecraft:spruce_slab');
    expect(nowSlab?.state).toEqual({ half: 'bottom' });

    // Single undo reverts Planks -> Slab
    useBuildStore.getState().undo();
    expect(useBuildStore.getState().voxels.get(voxelKey(0, 0, 0))?.blockId).toBe(
      'minecraft:oak_planks',
    );
  });

  it('caps undo stack at 50 and restores original build cleanly', () => {
    useBuildStore.getState().loadBuild(SAMPLE_BP);
    useBuildStore.getState().setEditMode(true);
    useBuildStore.getState().setActiveTool('place');

    for (let i = 0; i < 60; i++) {
      useBuildStore.getState().setActiveBrush(i % 2 === 0 ? 'minecraft:stone' : 'minecraft:dirt');
      useBuildStore.getState().applyCellEdit(3, 3);
    }
    expect(useBuildStore.getState().undoStack.length).toBeLessThanOrEqual(50);

    useBuildStore.getState().restoreOriginal();
    expect(useBuildStore.getState().voxels.has(voxelKey(3, 0, 3))).toBe(false);
    expect(useBuildStore.getState().hasLocalEdits).toBe(false);
  });

  it('detects remote version conflict against local phone edits and resolves cleanly', () => {
    saveLocalOverride('cabin', {
      buildId: 'cabin',
      baseVersion: 1,
      updatedAt: '2026-12-25T20:05:00Z',
      palette: ['minecraft:stone'],
      voxels: [[4, 0, 4, 0]],
    });

    const remoteV2: Blueprint = { ...SAMPLE_BP, version: 2 };
    useBuildStore.getState().loadBuild(remoteV2);

    expect(useBuildStore.getState().versionConflict).toEqual({
      localBaseVersion: 1,
      remoteVersion: 2,
    });
    // Preserves local voxels until user chooses
    expect(useBuildStore.getState().voxels.has(voxelKey(4, 0, 4))).toBe(true);

    // Choose remote v2
    useBuildStore.getState().resolveVersionConflict('use-remote');
    expect(useBuildStore.getState().versionConflict).toBeNull();
    expect(useBuildStore.getState().voxels.has(voxelKey(4, 0, 4))).toBe(false);
    expect(useBuildStore.getState().voxels.has(voxelKey(0, 0, 0))).toBe(true);
  });

  it('blocks entering editMode or mutating voxels while a version conflict is unresolved (Issue #3)', () => {
    saveLocalOverride('cabin', {
      buildId: 'cabin',
      baseVersion: 1,
      updatedAt: '2026-12-25T20:05:00Z',
      palette: ['minecraft:stone'],
      voxels: [[4, 0, 4, 0]],
    });
    useBuildStore.getState().loadBuild({ ...SAMPLE_BP, version: 2 });

    useBuildStore.getState().setEditMode(true);
    expect(useBuildStore.getState().editMode).toBe(false);
    useBuildStore.getState().applyCellEdit(1, 1);
    expect(useBuildStore.getState().voxels.has(voxelKey(1, 0, 1))).toBe(false);
    expect(useBuildStore.getState().versionConflict).toEqual({
      localBaseVersion: 1,
      remoteVersion: 2,
    });
  });
});
