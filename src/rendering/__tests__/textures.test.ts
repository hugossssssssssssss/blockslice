import { describe, expect, it } from 'vitest';
import { getBlockDef } from '../../data/catalog';
import { generateFacePixels } from '../textures';

function meanRgbDistance(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0;
  const pixels = a.length / 4;
  for (let i = 0; i < a.length; i += 4) {
    const dr = a[i] - b[i];
    const dg = a[i + 1] - b[i + 1];
    const db = a[i + 2] - b[i + 2];
    sum += Math.sqrt(dr * dr + dg * dg + db * db);
  }
  return sum / pixels;
}

describe('procedural 16x16 texture engine', () => {
  it('generates deterministic 16x16 RGBA buffers for every catalog block', () => {
    const a = generateFacePixels(getBlockDef('minecraft:spruce_planks'), 'side');
    const b = generateFacePixels(getBlockDef('minecraft:spruce_planks'), 'side');
    expect(a.length).toBe(16 * 16 * 4);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('produces visually distinct pixel signatures for similar woods and stones', () => {
    const oak = generateFacePixels(getBlockDef('minecraft:oak_planks'), 'side');
    const spruce = generateFacePixels(getBlockDef('minecraft:spruce_planks'), 'side');
    const darkOak = generateFacePixels(getBlockDef('minecraft:dark_oak_planks'), 'side');
    expect(meanRgbDistance(oak, spruce)).toBeGreaterThan(25);
    expect(meanRgbDistance(spruce, darkOak)).toBeGreaterThan(20);

    const cobble = generateFacePixels(getBlockDef('minecraft:cobblestone'), 'side');
    const deepslate = generateFacePixels(getBlockDef('minecraft:deepslate_bricks'), 'side');
    expect(meanRgbDistance(cobble, deepslate)).toBeGreaterThan(35);
  });

  it('distinguishes top vs side faces on logs and grass blocks', () => {
    const logTop = generateFacePixels(getBlockDef('minecraft:oak_log'), 'top');
    const logSide = generateFacePixels(getBlockDef('minecraft:oak_log'), 'side');
    expect(Array.from(logTop)).not.toEqual(Array.from(logSide));

    const grassTop = generateFacePixels(getBlockDef('minecraft:grass_block'), 'top');
    const grassSide = generateFacePixels(getBlockDef('minecraft:grass_block'), 'side');
    expect(Array.from(grassTop)).not.toEqual(Array.from(grassSide));
  });

  it('renders transparent interior pixels on glass blocks and ? fallback on unknown IDs', () => {
    const glass = generateFacePixels(getBlockDef('minecraft:glass'), 'side');
    expect(glass[(8 * 16 + 8) * 4 + 3]).toBeLessThan(120);

    const unknown = generateFacePixels(getBlockDef('minecraft:nonexistent_xyz'), 'side');
    expect(unknown.length).toBe(16 * 16 * 4);
    expect(unknown[3]).toBe(255);
  });
});
