import rawCatalog from '../../shared/block-catalog.json';
import type { BlockCategory, BlockDef, BlockShape, VoxelState } from '../types/blueprint';

export const BLOCK_CATEGORIES: readonly { id: BlockCategory; labelPt: string }[] = [
  { id: 'wood', labelPt: 'Madeiras' },
  { id: 'stone', labelPt: 'Pedras & Tijolos' },
  { id: 'glass', labelPt: 'Vidros' },
  { id: 'color', labelPt: 'Cores & Tapetes' },
  { id: 'nature', labelPt: 'Natureza' },
  { id: 'utility', labelPt: 'Luz & Detalhes' },
] as const;

export const BLOCK_CATALOG: readonly BlockDef[] = rawCatalog.blocks as BlockDef[];

const catalogMap = new Map<string, BlockDef>();
for (const block of BLOCK_CATALOG) {
  catalogMap.set(block.id, block);
}

const fallbackCache = new Map<string, BlockDef>();

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function hashToHexColor(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const r = 90 + ((h >>> 16) & 0x7f);
  const g = 90 + ((h >>> 8) & 0x7f);
  const b = 90 + (h & 0x7f);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function formatUnknownLabel(id: string): string {
  const slug = id.includes(':') ? id.split(':').slice(1).join(':') : id;
  return slug
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function isKnownBlock(id: string): boolean {
  return catalogMap.has(id);
}

export function getBlockDef(id: string): BlockDef {
  const known = catalogMap.get(id);
  if (known) return known;

  const cached = fallbackCache.get(id);
  if (cached) return cached;

  const label = formatUnknownLabel(id) || 'Unknown Block';
  const fallback: BlockDef = {
    id,
    namePt: `${label} (?)`,
    nameEn: label,
    category: 'utility',
    shape: 'cube',
    stackSize: 64,
    texture: {
      pattern: 'unknown',
      color: hashToHexColor(id),
      accent: '#1E293B',
    },
    isFallback: true,
  };
  fallbackCache.set(id, fallback);
  return fallback;
}

export function searchBlocks(query: string, category: BlockCategory | 'all' = 'all'): BlockDef[] {
  const tokens = stripAccents(query).split(/\s+/).filter(Boolean);
  return BLOCK_CATALOG.filter((block) => {
    if (category !== 'all' && block.category !== category) return false;
    if (tokens.length === 0) return true;
    const haystack = stripAccents(`${block.namePt} ${block.nameEn} ${block.id}`);
    return tokens.every((tok) => haystack.includes(tok));
  });
}

const ALLOWED_KEYS_BY_SHAPE: Record<BlockShape, readonly (keyof VoxelState)[]> = {
  cube: ['facing'],
  stairs: ['facing', 'half'],
  slab: ['half'],
  pillar: ['axis'],
  fence: [],
  fence_gate: ['facing'],
  wall: [],
  pane: [],
  door: ['facing', 'part'],
  trapdoor: ['facing', 'half', 'open'],
  lantern: ['hanging'],
  torch: ['facing'],
  carpet: [],
  bed: ['facing', 'part'],
  cross: [],
  button: ['facing'],
  chain: ['axis'],
  ladder: ['facing'],
  flower_pot: [],
  campfire: ['facing'],
  sign: ['facing'],
};

const ROTATABLE_CUBES = new Set(['minecraft:furnace', 'minecraft:chest', 'minecraft:barrel']);

export function getAllowedStateKeys(shape: BlockShape, blockId?: string): readonly (keyof VoxelState)[] {
  if (shape === 'cube') {
    return blockId && ROTATABLE_CUBES.has(blockId) ? ['facing'] : [];
  }
  return ALLOWED_KEYS_BY_SHAPE[shape];
}

export function getDefaultStateForShape(shape: BlockShape, blockId?: string): VoxelState | undefined {
  switch (shape) {
    case 'stairs':
      return { facing: 'n', half: 'bottom' };
    case 'slab':
      return { half: 'bottom' };
    case 'pillar':
      return { axis: 'y' };
    case 'fence_gate':
      return { facing: 'n' };
    case 'door':
      return { facing: 'n', part: 'lower' };
    case 'trapdoor':
      return { facing: 'n', half: 'bottom' };
    case 'lantern':
      return { hanging: false };
    case 'bed':
      return { facing: 'n', part: 'foot' };
    case 'button':
    case 'ladder':
    case 'sign':
      return { facing: 'n' };
    case 'chain':
      return { axis: 'y' };
    case 'cube':
      return blockId && ROTATABLE_CUBES.has(blockId) ? { facing: 'n' } : undefined;
    default:
      return undefined;
  }
}

export function normalizeStateForBlock(
  blockId: string,
  prevState?: VoxelState,
): VoxelState | undefined {
  const def = getBlockDef(blockId);
  const allowed = getAllowedStateKeys(def.shape, blockId);
  if (allowed.length === 0) return undefined;

  const defaults = getDefaultStateForShape(def.shape, blockId) ?? {};
  const next: VoxelState = { ...defaults };

  if (prevState) {
    for (const key of allowed) {
      const value = prevState[key];
      if (value === undefined) continue;
      if (key === 'half' && def.shape !== 'slab' && value === 'double') {
        next.half = 'bottom';
      } else if (key === 'part') {
        if (def.shape === 'door' && (value === 'lower' || value === 'upper')) {
          next.part = value;
        } else if (def.shape === 'bed' && (value === 'head' || value === 'foot')) {
          next.part = value;
        }
      } else {
        (next as Record<string, unknown>)[key] = value;
      }
    }
  }

  return Object.keys(next).length > 0 ? next : undefined;
}
