import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeCameraPose,
  computeEffectiveEmissiveIntensity,
  computeHorizonFog,
  extractAccentLights,
  resolveAtmosphere,
} from '../atmosphere';
import { validateBlueprint, voxelKey } from '../../data/blueprint';
import type { AtmospherePresetId, ResolvedVoxel } from '../../types/blueprint';

describe('atmosphere & photo-matched scene engine', () => {
  it('resolves distinct gothic vs daylight presets and softens shadows while slicing layers', () => {
    const fullGothic = resolveAtmosphere(
      'photo',
      { atmosphere: 'gothic', skyTop: '#3e3a5a', groundStyle: 'gothic_mist' },
      'full',
    );
    const daylight = resolveAtmosphere(
      'daylight',
      { atmosphere: 'gothic', skyTop: '#3e3a5a' },
      'full',
    );
    expect(fullGothic.presetId).toBe('gothic');
    expect(daylight.presetId).toBe('daylight');
    expect(fullGothic.skyTop).not.toBe(daylight.skyTop);
    expect(fullGothic.shadowEnabled).toBe(true);
    expect(fullGothic.glowHaloOpacity).toBeGreaterThan(daylight.glowHaloOpacity);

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
    expect(clean.enableHorizonFog).toBe(false);
  });

  it('places linear horizon fog strictly behind the build so voxels stay 100% haze-free', () => {
    const pose = computeCameraPose('photo', { x: 48, y: 81, z: 31 }, { cameraYawDeg: 16, cameraPitchDeg: 6 });
    const fog = computeHorizonFog({ x: 48, y: 81, z: 31 }, pose.distance);
    expect(fog.near).toBeGreaterThan(pose.distance * 1.45);
    expect(fog.far).toBeGreaterThan(fog.near + 100);
  });

  it('activates mood-only magical window/smoke glow in gothic/night modes and lantern glow everywhere', () => {
    expect(computeEffectiveEmissiveIntensity('minecraft:lantern', 0.65)).toBeGreaterThan(0.8);
    expect(computeEffectiveEmissiveIntensity('minecraft:magenta_stained_glass_pane', 0.65)).toBe(0);
    expect(computeEffectiveEmissiveIntensity('minecraft:magenta_stained_glass_pane', 1.35)).toBeGreaterThan(0.9);
    expect(computeEffectiveEmissiveIntensity('minecraft:cobblestone', 1.4)).toBe(0);
  });

  it('clusters glowing blocks into bounded facade accent point lights with halo colors', () => {
    const voxels = new Map<string, ResolvedVoxel>();
    const add = (x: number, y: number, z: number, blockId: string) =>
      voxels.set(voxelKey(x, y, z), { x, y, z, blockId });

    add(10, 4, 10, 'minecraft:lantern');
    add(11, 4, 10, 'minecraft:lantern');
    add(20, 12, 10, 'minecraft:magenta_glazed_terracotta');
    add(5, 2, 5, 'minecraft:cobblestone');

    const lights = extractAccentLights(voxels, { x: 30, y: 30, z: 20 }, 1.35, 6);
    expect(lights.length).toBe(2);
    expect(lights.some((l) => l.color === '#ffaa3b')).toBe(true);
    expect(lights.some((l) => l.color === '#e040fb')).toBe(true);
    expect(lights.every((l) => l.haloScale > 3)).toBe(true);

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
    expect(pose.position[0]).toBeLessThan(0);
    expect(pose.position[2]).toBeGreaterThan(0);
    expect(pose.position[1]).toBeGreaterThan(pose.target[1]);
    expect(pose.maxDistance).toBeGreaterThan(150);
  });

  it('safely falls back to daylight when a blueprint contains an unknown scene atmosphere key', () => {
    const resolved = resolveAtmosphere(
      'photo',
      { atmosphere: 'day' as AtmospherePresetId, skyTop: '#4e8fe0' },
      'full',
    );
    expect(resolved.presetId).toBe('daylight');
    expect(resolved.skyTop).toBe('#4e8fe0');
    expect(resolved.sunDirection).toHaveLength(3);
  });

  it('validates and resolves scene + camera cleanly for every published build in public/builds', () => {
    const buildsDir = path.resolve(process.cwd(), 'public', 'builds');
    const files = fs
      .readdirSync(buildsDir)
      .filter((f) => f.endsWith('.json') && f !== 'index.json');
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const raw = JSON.parse(fs.readFileSync(path.join(buildsDir, file), 'utf8'));
      const res = validateBlueprint(raw);
      expect(res.ok, `${file} failed validation`).toBe(true);
      if (!res.ok) continue;
      const atmo = resolveAtmosphere('photo', res.blueprint.scene, 'full');
      expect(atmo.skyTop).toMatch(/^#[0-9a-f]{6}$/i);
      const pose = computeCameraPose('photo', res.blueprint.dimensions, res.blueprint.scene, 36);
      expect(pose.distance).toBeGreaterThan(0);
    }
  });
});
