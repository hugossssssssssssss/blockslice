import { parseNbt, type NbtCompound } from './nbt';
import type { Axis, Blueprint, Facing, SlabHalf, VoxelState, VoxelTuple } from '../types/blueprint';

const AIR_BLOCKS = new Set([
  'minecraft:air',
  'minecraft:cave_air',
  'minecraft:void_air',
  'minecraft:structure_void',
]);

const MAX_NON_AIR_VOXELS = 250_000;

interface ParsedPaletteEntry {
  blockId: string;
  state?: VoxelState;
}

interface RawVoxel {
  x: number;
  y: number;
  z: number;
  entry: ParsedPaletteEntry;
}

function normalizeBlockId(rawName: string): string {
  const clean = rawName.trim().toLowerCase();
  if (!clean) return 'minecraft:air';
  return clean.includes(':') ? clean : `minecraft:${clean}`;
}

function mapFacing(raw: string | undefined): Facing | undefined {
  switch (raw) {
    case 'north':
    case 'n':
      return 'n';
    case 'south':
    case 's':
      return 's';
    case 'east':
    case 'e':
      return 'e';
    case 'west':
    case 'w':
      return 'w';
    default:
      return undefined;
  }
}

function mapProperties(props: Record<string, string> | undefined): VoxelState | undefined {
  if (!props) return undefined;
  const out: VoxelState = {};

  const facing = mapFacing(props.facing);
  if (facing) out.facing = facing;

  // Slab `type` takes precedence for half, else stair/trapdoor `half`
  if (props.type === 'top' || props.type === 'bottom' || props.type === 'double') {
    out.half = props.type as SlabHalf;
  } else if (props.half === 'top' || props.half === 'bottom') {
    out.half = props.half;
  } else if (props.half === 'upper' || props.half === 'lower') {
    out.part = props.half;
  }

  if (props.part === 'head' || props.part === 'foot') {
    out.part = props.part;
  }

  if (props.axis === 'x' || props.axis === 'y' || props.axis === 'z') {
    out.axis = props.axis as Axis;
  }

  if (props.hanging === 'true') out.hanging = true;
  else if (props.hanging === 'false') out.hanging = false;

  if (props.open === 'true') out.open = true;

  return Object.keys(out).length > 0 ? out : undefined;
}

function parseBlockStateString(raw: string): ParsedPaletteEntry {
  const bracketIdx = raw.indexOf('[');
  if (bracketIdx === -1) {
    return { blockId: normalizeBlockId(raw) };
  }
  const blockId = normalizeBlockId(raw.slice(0, bracketIdx));
  const inner = raw.slice(bracketIdx + 1, raw.endsWith(']') ? -1 : undefined);
  const props: Record<string, string> = {};
  for (const pair of inner.split(',')) {
    const eq = pair.indexOf('=');
    if (eq > 0) {
      props[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
    }
  }
  return { blockId, state: mapProperties(props) };
}

function parsePaletteCompound(item: NbtCompound): ParsedPaletteEntry {
  const blockId = normalizeBlockId(String(item.Name ?? 'minecraft:air'));
  const rawProps = item.Properties as Record<string, unknown> | undefined;
  if (!rawProps || typeof rawProps !== 'object') return { blockId };
  const props: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawProps)) {
    props[k] = String(v);
  }
  return { blockId, state: mapProperties(props) };
}

function titleFromFilename(filename: string): string {
  const base = filename
    .replace(/^.*[/\\]/, '')
    .replace(/\.(litematic|schem|schematic|nbt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!base) return 'Construção Importada';
  return base.replace(/\b\w/g, (m) => m.toUpperCase());
}

function slugFromTitle(title: string): string {
  const ascii = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return ascii || 'importado';
}

function extractLitematic(root: NbtCompound): {
  title?: string;
  author?: string;
  description?: string;
  voxels: RawVoxel[];
} {
  const regions = root.Regions as Record<string, NbtCompound>;
  const metadata = root.Metadata as NbtCompound | undefined;
  const voxels: RawVoxel[] = [];

  for (const region of Object.values(regions)) {
    if (!region || typeof region !== 'object') continue;
    const pos = region.Position as { x?: number; y?: number; z?: number } | undefined;
    const size = region.Size as { x?: number; y?: number; z?: number } | undefined;
    const rawPalette = region.BlockStatePalette as NbtCompound[] | undefined;
    const longs = region.BlockStates as BigInt64Array | undefined;

    if (!pos || !size || !Array.isArray(rawPalette) || !(longs instanceof BigInt64Array)) {
      continue;
    }

    const sx = Number(size.x ?? 0);
    const sy = Number(size.y ?? 0);
    const sz = Number(size.z ?? 0);
    const absX = Math.abs(sx);
    const absY = Math.abs(sy);
    const absZ = Math.abs(sz);
    if (absX === 0 || absY === 0 || absZ === 0) continue;

    const originX = sx < 0 ? Number(pos.x ?? 0) + sx + 1 : Number(pos.x ?? 0);
    const originY = sy < 0 ? Number(pos.y ?? 0) + sy + 1 : Number(pos.y ?? 0);
    const originZ = sz < 0 ? Number(pos.z ?? 0) + sz + 1 : Number(pos.z ?? 0);

    const palette = rawPalette.map(parsePaletteCompound);
    const bitsPerEntry = Math.max(2, 32 - Math.clz32(Math.max(1, palette.length - 1)));
    const bitsBig = BigInt(bitsPerEntry);
    const mask = (1n << bitsBig) - 1n;

    const volume = absX * absY * absZ;
    for (let index = 0; index < volume; index++) {
      const startBit = BigInt(index) * bitsBig;
      const startLong = Number(startBit >> 6n);
      if (startLong >= longs.length) break;
      const bitOffset = startBit & 63n;

      const lo = BigInt.asUintN(64, longs[startLong]);
      let palIdx: number;
      if (bitOffset + bitsBig <= 64n) {
        palIdx = Number((lo >> bitOffset) & mask);
      } else {
        const hi = startLong + 1 < longs.length ? BigInt.asUintN(64, longs[startLong + 1]) : 0n;
        palIdx = Number(((lo >> bitOffset) | (hi << (64n - bitOffset))) & mask);
      }

      const entry = palette[palIdx];
      if (!entry || AIR_BLOCKS.has(entry.blockId)) continue;

      const x = index % absX;
      const z = Math.floor(index / absX) % absZ;
      const y = Math.floor(index / (absX * absZ));

      voxels.push({
        x: originX + x,
        y: originY + y,
        z: originZ + z,
        entry,
      });
      if (voxels.length > MAX_NON_AIR_VOXELS) {
        throw new Error(
          `Schematic muito grande (mais de ${MAX_NON_AIR_VOXELS.toLocaleString('pt-BR')} blocos não-ar).`,
        );
      }
    }
  }

  return {
    title: typeof metadata?.Name === 'string' && metadata.Name.trim() ? metadata.Name.trim() : undefined,
    author: typeof metadata?.Author === 'string' && metadata.Author.trim() ? metadata.Author.trim() : undefined,
    description:
      typeof metadata?.Description === 'string' && metadata.Description.trim()
        ? metadata.Description.trim()
        : undefined,
    voxels,
  };
}

function decodeVarIntBlockData(
  data: Int8Array,
  width: number,
  height: number,
  length: number,
  paletteById: Map<number, ParsedPaletteEntry>,
): RawVoxel[] {
  const voxels: RawVoxel[] = [];
  const volume = width * height * length;
  let byteOffset = 0;
  let index = 0;

  while (byteOffset < data.length && index < volume) {
    let value = 0;
    let shift = 0;
    while (byteOffset < data.length) {
      const b = data[byteOffset++] & 0xff;
      value |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
      if (shift > 35) throw new Error('VarInt corrompido em BlockData do arquivo .schem.');
    }

    const entry = paletteById.get(value);
    if (entry && !AIR_BLOCKS.has(entry.blockId)) {
      const x = index % width;
      const z = Math.floor(index / width) % length;
      const y = Math.floor(index / (width * length));
      voxels.push({ x, y, z, entry });
      if (voxels.length > MAX_NON_AIR_VOXELS) {
        throw new Error(
          `Schematic muito grande (mais de ${MAX_NON_AIR_VOXELS.toLocaleString('pt-BR')} blocos não-ar).`,
        );
      }
    }
    index++;
  }

  return voxels;
}

function extractSpongeSchem(root: NbtCompound): {
  title?: string;
  author?: string;
  voxels: RawVoxel[];
} {
  // Support Sponge v3 (wrapped in root.Schematic) and Sponge v2 (direct root)
  const container =
    root.Schematic && typeof root.Schematic === 'object' ? (root.Schematic as NbtCompound) : root;

  const width = Number(container.Width ?? 0);
  const height = Number(container.Height ?? 0);
  const length = Number(container.Length ?? 0);
  if (width <= 0 || height <= 0 || length <= 0) {
    throw new Error('Dimensões inválidas no arquivo .schem.');
  }

  const blocksObj =
    container.Blocks && typeof container.Blocks === 'object' && !(container.Blocks instanceof Int8Array)
      ? (container.Blocks as NbtCompound)
      : container;

  const rawPalette = blocksObj.Palette as Record<string, number> | undefined;
  const rawData = (blocksObj.Data ?? blocksObj.BlockData) as Int8Array | undefined;

  if (!rawPalette || !(rawData instanceof Int8Array)) {
    throw new Error('Arquivo .schem sem Palette ou BlockData válidos.');
  }

  const paletteById = new Map<number, ParsedPaletteEntry>();
  for (const [stateStr, id] of Object.entries(rawPalette)) {
    paletteById.set(Number(id), parseBlockStateString(stateStr));
  }

  const metadata = container.Metadata as NbtCompound | undefined;
  return {
    title: typeof metadata?.Name === 'string' && metadata.Name.trim() ? metadata.Name.trim() : undefined,
    author: typeof metadata?.Author === 'string' && metadata.Author.trim() ? metadata.Author.trim() : undefined,
    voxels: decodeVarIntBlockData(rawData, width, height, length, paletteById),
  };
}

function extractVanillaStructure(root: NbtCompound): { voxels: RawVoxel[] } {
  const rawPalette =
    (root.palette as NbtCompound[] | undefined) ??
    ((root.palettes as NbtCompound[][] | undefined)?.[0] ?? []);
  const rawBlocks = (root.blocks as NbtCompound[] | undefined) ?? [];

  const palette = rawPalette.map(parsePaletteCompound);
  const voxels: RawVoxel[] = [];

  for (const b of rawBlocks) {
    const pos = b.pos as number[] | undefined;
    const stateIdx = Number(b.state ?? -1);
    if (!Array.isArray(pos) || pos.length < 3) continue;
    const entry = palette[stateIdx];
    if (!entry || AIR_BLOCKS.has(entry.blockId)) continue;

    voxels.push({
      x: Number(pos[0]),
      y: Number(pos[1]),
      z: Number(pos[2]),
      entry,
    });
    if (voxels.length > MAX_NON_AIR_VOXELS) {
      throw new Error(
        `Estrutura muito grande (mais de ${MAX_NON_AIR_VOXELS.toLocaleString('pt-BR')} blocos não-ar).`,
      );
    }
  }

  return { voxels };
}

export function parseSchematicFile(
  bytes: Uint8Array,
  filename: string,
  options?: { slugPrefix?: string },
): Blueprint {
  const { value: root } = parseNbt(bytes);

  let formatLabel = 'Schematic';
  let extracted: { title?: string; author?: string; description?: string; voxels: RawVoxel[] };

  if (root.Regions && typeof root.Regions === 'object') {
    formatLabel = 'Litematica (.litematic)';
    extracted = extractLitematic(root);
  } else if (
    (root.Schematic && typeof root.Schematic === 'object') ||
    (root.Palette && root.BlockData instanceof Int8Array)
  ) {
    formatLabel = 'Sponge Schematic (.schem)';
    extracted = extractSpongeSchem(root);
  } else if (Array.isArray(root.blocks) && (Array.isArray(root.palette) || Array.isArray(root.palettes))) {
    formatLabel = 'Estrutura Minecraft (.nbt)';
    extracted = extractVanillaStructure(root);
  } else if (root.Blocks instanceof Int8Array && typeof root.Width === 'number') {
    throw new Error(
      'Formato .schematic antigo (pré-1.13 com IDs numéricos) não é suportado. Exporte como .litematic ou .schem (Sponge v2/v3).',
    );
  } else {
    throw new Error(
      'Formato não reconhecido. Use arquivos .litematic (Litematica), .schem (WorldEdit/Sponge v2/v3) ou .nbt (Structure Block).',
    );
  }

  if (extracted.voxels.length === 0) {
    throw new Error('O arquivo schematic não contém nenhum bloco sólido.');
  }

  // Normalize coordinates so bounding box starts at (0, 0, 0) and deduplicate overlapping regions
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const v of extracted.voxels) {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
    if (v.z > maxZ) maxZ = v.z;
  }

  const dedup = new Map<string, { x: number; y: number; z: number; entry: ParsedPaletteEntry }>();
  for (const v of extracted.voxels) {
    const nx = v.x - minX;
    const ny = v.y - minY;
    const nz = v.z - minZ;
    dedup.set(`${nx},${ny},${nz}`, { x: nx, y: ny, z: nz, entry: v.entry });
  }

  const sorted = Array.from(dedup.values()).sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x);
  const palette: string[] = [];
  const palMap = new Map<string, number>();
  const voxels: VoxelTuple[] = [];

  for (const v of sorted) {
    let idx = palMap.get(v.entry.blockId);
    if (idx === undefined) {
      idx = palette.length;
      palette.push(v.entry.blockId);
      palMap.set(v.entry.blockId, idx);
    }
    voxels.push(v.entry.state ? [v.x, v.y, v.z, idx, v.entry.state] : [v.x, v.y, v.z, idx]);
  }

  const title = extracted.title || titleFromFilename(filename);
  const baseSlug = slugFromTitle(title);
  const slug = options?.slugPrefix ? `${options.slugPrefix}${baseSlug}` : baseSlug;
  const now = new Date().toISOString();
  const dims = {
    x: maxX - minX + 1,
    y: maxY - minY + 1,
    z: maxZ - minZ + 1,
  };

  const authorNote = extracted.author ? ` · Autor: ${extracted.author}` : '';
  return {
    schemaVersion: 1,
    id: slug,
    slug,
    title,
    version: 1,
    createdAt: now,
    updatedAt: now,
    dimensions: dims,
    referenceImages: [],
    summary:
      extracted.description ||
      `Importado 100% fiel de ${formatLabel} (${dims.x}×${dims.y}×${dims.z} · ${palette.length} blocos distintos${authorNote}).`,
    reconstructionNotes: `Importação exata bloco a bloco via ${formatLabel}${authorNote}.`,
    palette,
    voxels,
  };
}
