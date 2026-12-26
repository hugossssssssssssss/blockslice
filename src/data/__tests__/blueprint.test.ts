import { describe, expect, it } from 'vitest';
import {
  computeMaterials,
  formatStacks,
  getVoxelsForLayer,
  packVoxels,
  unpackVoxels,
  validateBlueprint,
  voxelKey,
} from '../blueprint';
import type { Blueprint, ResolvedVoxel } from '../../types/blueprint';

const VALID_BP: Blueprint = {
  schemaVersion: 1,
  id: 'test-hut',
  slug: 'test-hut',
  title: 'Test Hut',
  version: 1,
  createdAt: '2026-12-25T20:00:00Z',
  dimensions: { x: 4, y: 4, z: 4 },
  referenceImages: ['builds/images/test-hut-1.webp'],
  palette: [
    'minecraft:cobblestone',
    'minecraft:spruce_door',
    'minecraft:spruce_slab',
    'minecraft:red_bed',
  ],
  voxels: [
    [0, 0, 0, 0],
    [1, 0, 0, 2, { half: 'double' }],
    [2, 1, 0, 1, { facing: 'n', part: 'lower' }],
    [2, 2, 0, 1, { facing: 'n', part: 'upper' }],
    [0, 1, 2, 3, { facing: 'e', part: 'foot' }],
    [1, 1, 2, 3, { facing: 'e', part: 'head' }],
  ],
};

describe('blueprint validation & materials', () => {
  it('validates a well-formed blueprint and rejects duplicate or out-of-bounds voxels', () => {
    const okRes = validateBlueprint(VALID_BP);
    expect(okRes.ok).toBe(true);

    const dupRes = validateBlueprint({
      ...VALID_BP,
      voxels: [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
    });
    expect(dupRes.ok).toBe(false);

    const oobRes = validateBlueprint({
      ...VALID_BP,
      voxels: [[9, 0, 0, 0]],
    });
    expect(oobRes.ok).toBe(false);

    const badPalRes = validateBlueprint({
      ...VALID_BP,
      voxels: [[0, 0, 0, 99]],
    });
    expect(badPalRes.ok).toBe(false);
  });

  it('rejects uncataloged block IDs by default and accepts them with allowUnknownBlocks', () => {
    const unknownBp = {
      ...VALID_BP,
      palette: ['minecraft:unknown_magic_cube'],
      voxels: [[0, 0, 0, 0]],
    };
    expect(validateBlueprint(unknownBp).ok).toBe(false);
    const allowed = validateBlueprint(unknownBp, { allowUnknownBlocks: true });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.warnings.length).toBeGreaterThan(0);
    }
  });

  it('counts 2-tall doors and 2-part beds as 1 item in total, and double slabs as 2 slabs', () => {
    const map = unpackVoxels(VALID_BP);
    const total = computeMaterials(map.values(), 'total');

    const doorTotal = total.find((m) => m.blockId === 'minecraft:spruce_door');
    expect(doorTotal?.count).toBe(1);

    const bedTotal = total.find((m) => m.blockId === 'minecraft:red_bed');
    expect(bedTotal?.count).toBe(1);

    const slabTotal = total.find((m) => m.blockId === 'minecraft:spruce_slab');
    expect(slabTotal?.count).toBe(2);

    // Layer 0 double slab still counts as 2 slabs
    const layer0 = computeMaterials(getVoxelsForLayer(map, 0), 'layer');
    expect(layer0.find((m) => m.blockId === 'minecraft:spruce_slab')?.count).toBe(2);

    // Layer 2 upper-door voxel still reminds the user cleanly without doubling total
    const layer2 = computeMaterials(getVoxelsForLayer(map, 2), 'layer');
    const doorLayer2 = layer2.find((m) => m.blockId === 'minecraft:spruce_door');
    expect(doorLayer2?.count).toBe(1);
    expect(doorLayer2?.continuationOnly).toBe(true);
  });

  it('formats Minecraft stacks cleanly for 64, 16, and 1 stack sizes', () => {
    expect(formatStacks(38, 64)).toEqual({ primary: '38', total: 38 });
    expect(formatStacks(142, 64)).toEqual({ primary: '2×64 + 14', total: 142 });
    expect(formatStacks(128, 64)).toEqual({ primary: '2×64', total: 128 });
    expect(formatStacks(20, 16)).toEqual({ primary: '1×16 + 4', total: 20 });
    expect(formatStacks(3, 1)).toEqual({ primary: '3', total: 3 });
  });

  it('round-trips packVoxels and unpackVoxels preserving coordinates and states', () => {
    const map = unpackVoxels(VALID_BP);
    const packed = packVoxels(map);
    const restored = unpackVoxels({ ...VALID_BP, ...packed });
    expect(restored.size).toBe(map.size);
    const doorLower: ResolvedVoxel | undefined = restored.get(voxelKey(2, 1, 0));
    expect(doorLower?.blockId).toBe('minecraft:spruce_door');
    expect(doorLower?.state).toEqual({ facing: 'n', part: 'lower' });
  });

  it('preserves optional scene preset metadata during validateBlueprint', () => {
    const withScene = {
      ...VALID_BP,
      scene: {
        atmosphere: 'gothic' as const,
        skyTop: '#3b3659',
        cameraYawDeg: -23,
        cameraPitchDeg: 9,
      },
    };
    const res = validateBlueprint(withScene);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.blueprint.scene?.atmosphere).toBe('gothic');
      expect(res.blueprint.scene?.cameraYawDeg).toBe(-23);
    }
  });
});
