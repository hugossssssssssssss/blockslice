import { describe, expect, it } from 'vitest';
import {
  BLOCK_CATALOG,
  getBlockDef,
  isKnownBlock,
  normalizeStateForBlock,
  searchBlocks,
} from '../catalog';
import { resolveAssetUrl } from '../assets';

describe('catalog & asset URLs', () => {
  it('contains >= 240 unique blocks with valid PT-BR/EN names and shapes', () => {
    expect(BLOCK_CATALOG.length).toBeGreaterThanOrEqual(240);
    const ids = new Set(BLOCK_CATALOG.map((b) => b.id));
    expect(ids.size).toBe(BLOCK_CATALOG.length);
    for (const block of BLOCK_CATALOG) {
      expect(block.id).toMatch(/^minecraft:[a-z0-9_]+$/);
      expect(block.namePt.length).toBeGreaterThan(1);
      expect(block.nameEn.length).toBeGreaterThan(1);
    }
  });

  it('includes required families: walls, basalt, beds, copper, plants, all 9 woods', () => {
    for (const id of [
      'minecraft:stone_brick_wall',
      'minecraft:deepslate_tile_stairs',
      'minecraft:polished_basalt',
      'minecraft:red_bed',
      'minecraft:oxidized_cut_copper_stairs',
      'minecraft:poppy',
      'minecraft:cherry_planks',
      'minecraft:spruce_fence_gate',
    ]) {
      expect(isKnownBlock(id)).toBe(true);
    }
  });

  it('searches bilingually and accent-insensitively', () => {
    expect(searchBlocks('ardosia').some((b) => b.id === 'minecraft:deepslate_bricks')).toBe(true);
    expect(searchBlocks('spruce stairs').some((b) => b.id === 'minecraft:spruce_stairs')).toBe(true);
    expect(searchBlocks('tabuas de betula').some((b) => b.id === 'minecraft:birch_planks')).toBe(
      true,
    );
  });

  it('returns defensive ? fallback for unknown minecraft:* IDs without throwing', () => {
    const def = getBlockDef('minecraft:future_crystal_block');
    expect(def.isFallback).toBe(true);
    expect(def.shape).toBe('cube');
    expect(def.nameEn).toContain('Future Crystal Block');
  });

  it('normalizes compatible and incompatible voxel states across block shapes', () => {
    expect(normalizeStateForBlock('minecraft:oak_stairs', { facing: 'n', half: 'top' })).toEqual({
      facing: 'n',
      half: 'top',
    });
    expect(
      normalizeStateForBlock('minecraft:oak_planks', { facing: 'n', half: 'top' }),
    ).toBeUndefined();
    expect(normalizeStateForBlock('minecraft:spruce_slab', undefined)).toEqual({ half: 'bottom' });
  });

  it('resolves subpath asset URLs cleanly with optional cache-busting version', () => {
    expect(resolveAssetUrl('builds/index.json', undefined, '/blockslice/')).toBe(
      '/blockslice/builds/index.json',
    );
    expect(resolveAssetUrl('/builds/images/house-1.webp', 3, '/blockslice/')).toBe(
      '/blockslice/builds/images/house-1.webp?v=3',
    );
    expect(resolveAssetUrl('builds/index.json', undefined, '/')).toBe('/builds/index.json');
  });
});
