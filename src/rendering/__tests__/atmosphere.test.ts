import { describe, expect, it } from 'vitest';
import {
  computeCameraPose,
  computeEffectiveEmissiveIntensity,
  extractAccentLights,
  resolveAtmosphere,
} from '../atmosphere';
import { voxelKey } from '../../data/blueprint';
import type { ResolvedVoxel } from '../../types/blueprint';

describe('atmosphere & photo-matched scene engine', () => {
  it('resolves per-build photo scene presets and softens shadows while slicing layers', () => {
    const fullGothic = resolveAtmosphere(
      'photo',
      { atmosphere: 'gothic', skyTop: '#3e3a5a', groundStyle: 'gothic_mist' },
      'full',
    );
    expect(fullGothic.presetId).toBe('gothic');
    expect(fullGothic.skyTop).toBe('#3e3a5a');
    expect(fullGothic.shadowEnabled).toBe(true);
    expect(fullGothic.shadowIntensity).toBeGreaterThan(0.5);
    expect(fullGothic.bloomStrength).toBeGreaterThan(0.3);

    const slicingGothic = resolveAtmosphere(
      'photo',
      { atmosphere: 'gothic', skyTop: '#3e3a5a' },
      'layer',
    );
    expect(slicingGothic.shadowIntensity).toBeLessThanOrEqual(0.3);
    expect(slicingGothic.gridOpacity).toBeGreaterThanOrEqual(0.5);

    const clean = resolveAtmosphere('clean', { atmosphere: 'gothic' }, 'full');
    expect(clean.shadowEnabled).toBe(false);
    expect(clean.showSkyDome).toBe(false);
    expect(clean.bloomStrength).toBe(0);
  });

  it('activates mood-only magical window/smoke glow in gothic/night modes and lantern glow everywhere', () => {
    expect(computeEffectiveEmissiveIntensity('minecraft:lantern', 0.7)).toBeGreaterThan(0.8);
    expect(computeEffectiveEmissiveIntensity('minecraft:magenta_stained_glass_pane', 0.7)).toBe(0);
    expect(computeEffectiveEmissiveIntensity('minecraft:magenta_stained_glass_pane', 1.25)).toBeGreaterThan(0.9);
    expect(computeEffectiveEmissiveIntensity('minecraft:cobblestone', 1.4)).toBe(0);
  });

  it('clusters glowing blocks into bounded facade accent point lights', () => {
    const voxels = new Map<string, ResolvedVoxel>();
    const add = (x: number, y: number, z: number, blockId: string) =>
      voxels.set(voxelKey(x, y, z), { x, y, z, blockId });

    add(10, 4, 10, 'minecraft:lantern');
    add(11, 4, 10, 'minecraft:lantern');
    add(20, 12, 10, 'minecraft:magenta_glazed_terracotta');
    add(5, 2, 5, 'minecraft:cobblestone');

    const lights = extractAccentLights(voxels, { x: 30, y: 30, z: 20 }, 1.25, 6);
    expect(lights.length).toBe(2);
    expect(lights.some((l) => l.color === '#ffaa3b')).toBe(true);
    expect(lights.some((l) => l.color === '#e040fb')).toBe(true);

    const none = extractAccentLights(voxels, { x: 30, y: 30, z: 20 }, 0.2, 6);
    expect(none).toHaveLength(0);
  });

  it('computes front-left photo camera pose matching negative yaw angles', () => {
    const pose = computeCameraPose(
      'photo',
      { x: 47, y: 50, z: 29 },
      { cameraYawDeg: -23, cameraPitchDeg: 9 },
      34,
    );
    // Negative yaw => camera on -X (left), +Z (front), slightly elevated
    expect(pose.position[0]).toBeLessThan(0);
    expect(pose.position[2]).toBeGreaterThan(0);
    expect(pose.position[1]).toBeGreaterThan(pose.target[1]);
    expect(pose.maxDistance).toBeGreaterThan(150);
  });
});
