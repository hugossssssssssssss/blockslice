import { describe, expect, it } from 'vitest';
import { gzipSync } from 'fflate';
import { encodeNbt, parseNbt, type NbtTag } from '../nbt';
import { parseSchematicFile } from '../schematicImporter';

// Helper to pack Litematica tight bit-packed long array (LSB-first across 64-bit boundaries)
function packLitematicaBits(indices: number[], bitsPerEntry: number): BigInt64Array {
  const totalBits = BigInt(indices.length) * BigInt(bitsPerEntry);
  const longCount = Number((totalBits + 63n) / 64n);
  const longs = new BigInt64Array(longCount);
  const mask = (1n << BigInt(bitsPerEntry)) - 1n;

  for (let i = 0; i < indices.length; i++) {
    const val = BigInt(indices[i]) & mask;
    const startBit = BigInt(i) * BigInt(bitsPerEntry);
    const startLong = Number(startBit >> 6n);
    const bitOffset = startBit & 63n;

    let lo = BigInt.asUintN(64, longs[startLong]);
    lo |= (val << bitOffset) & 0xffffffffffffffffn;
    longs[startLong] = BigInt.asIntN(64, lo);

    if (bitOffset + BigInt(bitsPerEntry) > 64n) {
      let hi = BigInt.asUintN(64, longs[startLong + 1]);
      hi |= val >> (64n - bitOffset);
      longs[startLong + 1] = BigInt.asIntN(64, hi);
    }
  }
  return longs;
}

function encodeVarInts(values: number[]): Int8Array {
  const bytes: number[] = [];
  for (let v of values) {
    while (true) {
      let b = v & 0x7f;
      v >>>= 7;
      if (v !== 0) b |= 0x80;
      bytes.push(b > 127 ? b - 256 : b);
      if (v === 0) break;
    }
  }
  return new Int8Array(bytes);
}

describe('NBT & Minecraft Schematic Importer (.litematic, .schem, .nbt)', () => {
  it('round-trips binary gzipped NBT compounds, lists, arrays, and 64-bit longs', () => {
    const root: NbtTag = {
      type: 'compound',
      value: {
        Version: { type: 'int', value: 6 },
        Title: { type: 'string', value: 'Castelo Teste' },
        BlockStates: { type: 'longArray', value: new BigInt64Array([1234567890123456n, -42n]) },
      },
    };
    const gz = gzipSync(encodeNbt('', root));
    const parsed = parseNbt(gz);
    expect(parsed.value.Version).toBe(6);
    expect(parsed.value.Title).toBe('Castelo Teste');
    expect(Array.from(parsed.value.BlockStates as BigInt64Array)).toEqual([
      1234567890123456n,
      -42n,
    ]);
  });

  it('imports a gzipped .litematic with negative region size, cross-word bit-packing, and Minecraft block states', () => {
    // 3x2x2 region with negative X size (-3), 5 palette entries -> 3 bits/entry (crosses 64-bit boundary easily if >21 entries; let's use 3x4x2 = 24 entries!)
    const W = 3;
    const H = 4;
    const D = 2;
    const indices = new Array(W * H * D).fill(0); // 0 = air
    // YZX index = (y * D + z) * W + x
    const idx = (x: number, y: number, z: number) => (y * D + z) * W + x;
    indices[idx(0, 0, 0)] = 1; // cobblestone
    indices[idx(1, 0, 0)] = 2; // spruce_stairs[facing=north, half=top]
    indices[idx(2, 0, 0)] = 3; // oak_slab[type=double]
    indices[idx(0, 1, 1)] = 4; // spruce_door[facing=east, half=lower]
    indices[idx(0, 2, 1)] = 5; // spruce_door[facing=east, half=upper]
    indices[idx(2, 3, 1)] = 6; // lantern[hanging=true] (index 23 -> bits 69..71, crosses 64-bit boundary!)

    const longs = packLitematicaBits(indices, 3);
    const litematicTag: NbtTag = {
      type: 'compound',
      value: {
        Version: { type: 'int', value: 6 },
        Metadata: {
          type: 'compound',
          value: {
            Name: { type: 'string', value: 'Maroon Tower Test' },
            Author: { type: 'string', value: 'GraySun' },
          },
        },
        Regions: {
          type: 'compound',
          value: {
            Main: {
              type: 'compound',
              value: {
                Position: {
                  type: 'compound',
                  value: {
                    x: { type: 'int', value: 10 },
                    y: { type: 'int', value: 64 },
                    z: { type: 'int', value: 5 },
                  },
                },
                Size: {
                  type: 'compound',
                  value: {
                    x: { type: 'int', value: -W },
                    y: { type: 'int', value: H },
                    z: { type: 'int', value: D },
                  },
                },
                BlockStatePalette: {
                  type: 'list',
                  itemType: 'compound',
                  value: [
                    { Name: { type: 'string', value: 'minecraft:air' } },
                    { Name: { type: 'string', value: 'minecraft:cobblestone' } },
                    {
                      Name: { type: 'string', value: 'minecraft:spruce_stairs' },
                      Properties: {
                        type: 'compound',
                        value: {
                          facing: { type: 'string', value: 'north' },
                          half: { type: 'string', value: 'top' },
                        },
                      },
                    },
                    {
                      Name: { type: 'string', value: 'minecraft:oak_slab' },
                      Properties: {
                        type: 'compound',
                        value: { type: { type: 'string', value: 'double' } },
                      },
                    },
                    {
                      Name: { type: 'string', value: 'minecraft:spruce_door' },
                      Properties: {
                        type: 'compound',
                        value: {
                          facing: { type: 'string', value: 'east' },
                          half: { type: 'string', value: 'lower' },
                        },
                      },
                    },
                    {
                      Name: { type: 'string', value: 'minecraft:spruce_door' },
                      Properties: {
                        type: 'compound',
                        value: {
                          facing: { type: 'string', value: 'east' },
                          half: { type: 'string', value: 'upper' },
                        },
                      },
                    },
                    {
                      Name: { type: 'string', value: 'minecraft:lantern' },
                      Properties: {
                        type: 'compound',
                        value: { hanging: { type: 'string', value: 'true' } },
                      },
                    },
                  ],
                },
                BlockStates: { type: 'longArray', value: longs },
              },
            },
          },
        },
      },
    };

    const bytes = gzipSync(encodeNbt('', litematicTag));
    const bp = parseSchematicFile(bytes, 'maroon_tower.litematic');

    expect(bp.title).toBe('Maroon Tower Test');
    expect(bp.dimensions).toEqual({ x: 3, y: 4, z: 2 });
    expect(bp.voxels.length).toBe(6);

    const byCoord = new Map(
      bp.voxels.map((v) => [`${v[0]},${v[1]},${v[2]}`, { id: bp.palette[v[3]], state: v[4] }]),
    );
    expect(byCoord.get('0,0,0')).toEqual({ id: 'minecraft:cobblestone', state: undefined });
    expect(byCoord.get('1,0,0')).toEqual({
      id: 'minecraft:spruce_stairs',
      state: { facing: 'n', half: 'top' },
    });
    expect(byCoord.get('2,0,0')).toEqual({
      id: 'minecraft:oak_slab',
      state: { half: 'double' },
    });
    expect(byCoord.get('0,1,1')).toEqual({
      id: 'minecraft:spruce_door',
      state: { facing: 'e', part: 'lower' },
    });
    expect(byCoord.get('0,2,1')).toEqual({
      id: 'minecraft:spruce_door',
      state: { facing: 'e', part: 'upper' },
    });
    expect(byCoord.get('2,3,1')).toEqual({
      id: 'minecraft:lantern',
      state: { hanging: true },
    });
  });

  it('imports Sponge .schem v2 and v3 with multi-byte VarInts and bracketed states', () => {
    const paletteObj: Record<string, NbtTag> = {
      'minecraft:air': { type: 'int', value: 0 },
      'minecraft:stripped_spruce_log[axis=x]': { type: 'int', value: 130 }, // multi-byte varint!
      'minecraft:red_nether_brick_stairs[facing=west,half=bottom]': { type: 'int', value: 2 },
    };
    const data = encodeVarInts([130, 0, 0, 2]); // 2x1x2

    const schemV3: NbtTag = {
      type: 'compound',
      value: {
        Schematic: {
          type: 'compound',
          value: {
            Version: { type: 'int', value: 3 },
            Width: { type: 'short', value: 2 },
            Height: { type: 'short', value: 1 },
            Length: { type: 'short', value: 2 },
            Blocks: {
              type: 'compound',
              value: {
                Palette: { type: 'compound', value: paletteObj },
                Data: { type: 'byteArray', value: data },
              },
            },
          },
        },
      },
    };

    const bp = parseSchematicFile(gzipSync(encodeNbt('', schemV3)), 'watchtower.schem');
    expect(bp.title).toBe('Watchtower');
    expect(bp.dimensions).toEqual({ x: 2, y: 1, z: 2 });
    expect(bp.voxels.length).toBe(2);
    const entries = bp.voxels.map((v) => ({
      pos: [v[0], v[1], v[2]],
      id: bp.palette[v[3]],
      state: v[4],
    }));
    expect(entries).toContainEqual({
      pos: [0, 0, 0],
      id: 'minecraft:stripped_spruce_log',
      state: { axis: 'x' },
    });
    expect(entries).toContainEqual({
      pos: [1, 0, 1],
      id: 'minecraft:red_nether_brick_stairs',
      state: { facing: 'w', half: 'bottom' },
    });
  });

  it('imports vanilla Minecraft Structure .nbt files and trims empty margins', () => {
    const nbtTag: NbtTag = {
      type: 'compound',
      value: {
        size: {
          type: 'list',
          itemType: 'int',
          value: [5, 5, 5],
        },
        palette: {
          type: 'list',
          itemType: 'compound',
          value: [
            { Name: { type: 'string', value: 'minecraft:air' } },
            { Name: { type: 'string', value: 'minecraft:clay' } },
            { Name: { type: 'string', value: 'minecraft:diorite' } },
          ],
        },
        blocks: {
          type: 'list',
          itemType: 'compound',
          value: [
            { pos: { type: 'list', itemType: 'int', value: [2, 2, 2] }, state: { type: 'int', value: 1 } },
            { pos: { type: 'list', itemType: 'int', value: [3, 3, 2] }, state: { type: 'int', value: 2 } },
            { pos: { type: 'list', itemType: 'int', value: [0, 0, 0] }, state: { type: 'int', value: 0 } },
          ],
        },
      },
    };

    const bp = parseSchematicFile(gzipSync(encodeNbt('', nbtTag)), 'small_arch.nbt');
    expect(bp.dimensions).toEqual({ x: 2, y: 2, z: 1 });
    expect(bp.voxels.length).toBe(2);
  });

  it('gives a helpful Portuguese error for legacy pre-1.13 .schematic files', () => {
    const legacy: NbtTag = {
      type: 'compound',
      value: {
        Width: { type: 'short', value: 2 },
        Height: { type: 'short', value: 2 },
        Length: { type: 'short', value: 2 },
        Blocks: { type: 'byteArray', value: new Int8Array([1, 0, 0, 0, 0, 0, 0, 0]) },
      },
    };
    expect(() => parseSchematicFile(gzipSync(encodeNbt('Schematic', legacy)), 'old.schematic')).toThrow(
      /pré-1\.13|\.litematic|\.schem/i,
    );
  });
});
