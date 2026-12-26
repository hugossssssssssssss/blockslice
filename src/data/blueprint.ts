import { getBlockDef, isKnownBlock } from './catalog';
import type {
  Axis,
  Blueprint,
  BuildScenePreset,
  Facing,
  MaterialEntry,
  ResolvedVoxel,
  SlabHalf,
  VoxelState,
  VoxelTuple,
} from '../types/blueprint';

export function voxelKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

export function parseVoxelKey(key: string): { x: number; y: number; z: number } {
  const [x, y, z] = key.split(',').map(Number);
  return { x, y, z };
}

const VALID_FACING = new Set<Facing>(['n', 's', 'e', 'w']);
const VALID_HALF = new Set<SlabHalf>(['bottom', 'top', 'double']);
const VALID_AXIS = new Set<Axis>(['x', 'y', 'z']);
const VALID_PART = new Set(['lower', 'upper', 'head', 'foot']);

function validateVoxelState(state: unknown, idx: number, errors: string[]): void {
  if (typeof state !== 'object' || state === null || Array.isArray(state)) {
    errors.push(`Voxel #${idx}: state must be an object`);
    return;
  }
  const s = state as Record<string, unknown>;
  if (s.facing !== undefined && !VALID_FACING.has(s.facing as Facing)) {
    errors.push(`Voxel #${idx}: invalid facing "${String(s.facing)}"`);
  }
  if (s.half !== undefined && !VALID_HALF.has(s.half as SlabHalf)) {
    errors.push(`Voxel #${idx}: invalid half "${String(s.half)}"`);
  }
  if (s.axis !== undefined && !VALID_AXIS.has(s.axis as Axis)) {
    errors.push(`Voxel #${idx}: invalid axis "${String(s.axis)}"`);
  }
  if (s.hanging !== undefined && typeof s.hanging !== 'boolean') {
    errors.push(`Voxel #${idx}: hanging must be boolean`);
  }
  if (s.open !== undefined && typeof s.open !== 'boolean') {
    errors.push(`Voxel #${idx}: open must be boolean`);
  }
  if (s.part !== undefined && !VALID_PART.has(String(s.part))) {
    errors.push(`Voxel #${idx}: invalid part "${String(s.part)}"`);
  }
}

export function validateBlueprint(
  raw: unknown,
  opts?: { allowUnknownBlocks?: boolean },
): { ok: true; blueprint: Blueprint; warnings: string[] } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, errors: ['Blueprint must be a JSON object'] };
  }

  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  if (typeof obj.id !== 'string' || !obj.id.trim()) errors.push('id must be a non-empty string');
  if (typeof obj.slug !== 'string' || !/^[a-z0-9-]+$/.test(obj.slug)) {
    errors.push('slug must match ^[a-z0-9-]+$');
  }
  if (typeof obj.title !== 'string' || !obj.title.trim()) {
    errors.push('title must be a non-empty string');
  }
  if (typeof obj.version !== 'number' || !Number.isInteger(obj.version) || obj.version < 1) {
    errors.push('version must be an integer >= 1');
  }

  const dims = obj.dimensions as Record<string, unknown> | undefined;
  const dx = Number(dims?.x);
  const dy = Number(dims?.y);
  const dz = Number(dims?.z);
  if (
    !dims ||
    !Number.isInteger(dx) ||
    !Number.isInteger(dy) ||
    !Number.isInteger(dz) ||
    dx < 1 ||
    dy < 1 ||
    dz < 1
  ) {
    errors.push('dimensions { x, y, z } must be positive integers');
  }

  if (!Array.isArray(obj.palette) || obj.palette.length === 0) {
    errors.push('palette must be a non-empty array of block IDs');
  } else {
    for (let i = 0; i < obj.palette.length; i++) {
      const id = obj.palette[i];
      if (typeof id !== 'string' || !/^minecraft:[a-z0-9_]+$/.test(id)) {
        errors.push(`palette[${i}]: invalid block ID "${String(id)}"`);
      } else if (!isKnownBlock(id)) {
        if (opts?.allowUnknownBlocks) {
          warnings.push(`palette[${i}]: uncataloged block "${id}" will render with fallback ?`);
        } else {
          errors.push(`palette[${i}]: uncataloged block ID "${id}"`);
        }
      }
    }
  }

  if (!Array.isArray(obj.voxels) || obj.voxels.length === 0) {
    errors.push('voxels must be a non-empty array');
  } else if (Array.isArray(obj.palette) && Number.isInteger(dx) && Number.isInteger(dy) && Number.isInteger(dz)) {
    const occupied = new Set<string>();
    for (let i = 0; i < obj.voxels.length; i++) {
      const tuple = obj.voxels[i];
      if (!Array.isArray(tuple) || (tuple.length !== 4 && tuple.length !== 5)) {
        errors.push(`Voxel #${i}: must be a 4- or 5-element tuple`);
        continue;
      }
      const [x, y, z, pIdx, state] = tuple;
      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        !Number.isInteger(z) ||
        x < 0 ||
        y < 0 ||
        z < 0 ||
        x >= dx ||
        y >= dy ||
        z >= dz
      ) {
        errors.push(`Voxel #${i}: coordinates (${x},${y},${z}) out of bounds (${dx}x${dy}x${dz})`);
        continue;
      }
      if (!Number.isInteger(pIdx) || pIdx < 0 || pIdx >= obj.palette.length) {
        errors.push(`Voxel #${i}: paletteIndex ${pIdx} out of range`);
        continue;
      }
      const key = voxelKey(x, y, z);
      if (occupied.has(key)) {
        errors.push(`Voxel #${i}: duplicate coordinates (${x},${y},${z})`);
        continue;
      }
      occupied.add(key);
      if (state !== undefined) {
        validateVoxelState(state, i, errors);
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const refImages = Array.isArray(obj.referenceImages)
    ? obj.referenceImages.filter((item): item is string => typeof item === 'string')
    : [];

  const scene =
    obj.scene && typeof obj.scene === 'object' && !Array.isArray(obj.scene)
      ? ({ ...(obj.scene as Record<string, unknown>) } as BuildScenePreset)
      : undefined;

  return {
    ok: true,
    warnings,
    blueprint: {
      schemaVersion: 1,
      id: obj.id as string,
      slug: obj.slug as string,
      title: obj.title as string,
      version: obj.version as number,
      createdAt:
        typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
      dimensions: { x: dx, y: dy, z: dz },
      referenceImages: refImages,
      reconstructionNotes:
        typeof obj.reconstructionNotes === 'string' ? obj.reconstructionNotes : undefined,
      summary: typeof obj.summary === 'string' ? obj.summary : undefined,
      ...(scene ? { scene } : {}),
      palette: obj.palette as string[],
      voxels: obj.voxels as VoxelTuple[],
    },
  };
}

export function unpackVoxels(bp: Pick<Blueprint, 'palette' | 'voxels'>): Map<string, ResolvedVoxel> {
  const map = new Map<string, ResolvedVoxel>();
  for (const tuple of bp.voxels) {
    const [x, y, z, pIdx, state] = tuple;
    const blockId = bp.palette[pIdx];
    if (!blockId) continue;
    map.set(voxelKey(x, y, z), {
      x,
      y,
      z,
      blockId,
      state: state ? { ...state } : undefined,
    });
  }
  return map;
}

export function packVoxels(voxels: Map<string, ResolvedVoxel>): {
  palette: string[];
  voxels: VoxelTuple[];
} {
  const palette: string[] = [];
  const paletteMap = new Map<string, number>();
  const tuples: VoxelTuple[] = [];

  const sorted = Array.from(voxels.values()).sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x);
  for (const v of sorted) {
    let idx = paletteMap.get(v.blockId);
    if (idx === undefined) {
      idx = palette.length;
      palette.push(v.blockId);
      paletteMap.set(v.blockId, idx);
    }
    if (v.state && Object.keys(v.state).length > 0) {
      tuples.push([v.x, v.y, v.z, idx, { ...v.state }]);
    } else {
      tuples.push([v.x, v.y, v.z, idx]);
    }
  }
  return { palette, voxels: tuples };
}

export function getVoxelsForLayer(
  voxels: Map<string, ResolvedVoxel>,
  y: number,
): ResolvedVoxel[] {
  const result: ResolvedVoxel[] = [];
  for (const v of voxels.values()) {
    if (v.y === y) result.push(v);
  }
  return result;
}

export function formatStacks(
  count: number,
  stackSize = 64,
): { primary: string; total: number } {
  if (stackSize <= 1 || count < stackSize) {
    return { primary: String(count), total: count };
  }
  const stacks = Math.floor(count / stackSize);
  const rem = count % stackSize;
  const primary = rem === 0 ? `${stacks}×${stackSize}` : `${stacks}×${stackSize} + ${rem}`;
  return { primary, total: count };
}

interface CounterBucket {
  regular: number;
  lower: number;
  upper: number;
  foot: number;
  head: number;
  untaggedMulti: number;
}

export function computeMaterials(
  voxels: Iterable<ResolvedVoxel>,
  mode: 'total' | 'layer',
): MaterialEntry[] {
  const buckets = new Map<string, CounterBucket>();

  const getBucket = (id: string): CounterBucket => {
    let b = buckets.get(id);
    if (!b) {
      b = { regular: 0, lower: 0, upper: 0, foot: 0, head: 0, untaggedMulti: 0 };
      buckets.set(id, b);
    }
    return b;
  };

  for (const v of voxels) {
    const def = getBlockDef(v.blockId);
    const b = getBucket(v.blockId);

    if (def.shape === 'slab') {
      b.regular += v.state?.half === 'double' ? 2 : 1;
    } else if (def.shape === 'door') {
      if (v.state?.part === 'lower') b.lower += 1;
      else if (v.state?.part === 'upper') b.upper += 1;
      else b.untaggedMulti += 1;
    } else if (def.shape === 'bed') {
      if (v.state?.part === 'foot') b.foot += 1;
      else if (v.state?.part === 'head') b.head += 1;
      else b.untaggedMulti += 1;
    } else {
      b.regular += 1;
    }
  }

  const entries: MaterialEntry[] = [];
  for (const [blockId, b] of buckets.entries()) {
    const def = getBlockDef(blockId);
    let count = b.regular;
    let continuationOnly = false;

    if (def.shape === 'door') {
      if (mode === 'total') {
        count = Math.max(b.lower, b.upper) + Math.ceil(b.untaggedMulti / 2);
      } else {
        count = b.lower + b.upper + b.untaggedMulti;
        continuationOnly = b.upper > 0 && b.lower === 0 && b.untaggedMulti === 0;
      }
    } else if (def.shape === 'bed') {
      count = Math.max(b.foot, b.head) + Math.ceil(b.untaggedMulti / 2);
    }

    if (count <= 0) continue;
    const formatted = formatStacks(count, def.stackSize);
    entries.push({
      blockId,
      def,
      count,
      stacksPrimary: formatted.primary,
      ...(continuationOnly ? { continuationOnly: true } : {}),
    });
  }

  entries.sort((a, b) => b.count - a.count || a.def.namePt.localeCompare(b.def.namePt, 'pt-BR'));
  return entries;
}

const FACING_ORDER: readonly Facing[] = ['n', 'e', 's', 'w'];
const AXIS_ORDER: readonly Axis[] = ['y', 'x', 'z'];
const SLAB_ORDER: readonly SlabHalf[] = ['bottom', 'top', 'double'];

export function cycleVoxelOrientation(blockId: string, state?: VoxelState): VoxelState | undefined {
  const def = getBlockDef(blockId);
  switch (def.shape) {
    case 'stairs': {
      const facing = state?.facing ?? 'n';
      const half = state?.half === 'top' ? 'top' : 'bottom';
      const idx = FACING_ORDER.indexOf(facing);
      if (idx === FACING_ORDER.length - 1) {
        return { facing: 'n', half: half === 'bottom' ? 'top' : 'bottom' };
      }
      return { facing: FACING_ORDER[idx + 1], half };
    }
    case 'trapdoor': {
      const facing = state?.facing ?? 'n';
      const half = state?.half === 'top' ? 'top' : 'bottom';
      const open = Boolean(state?.open);
      const idx = FACING_ORDER.indexOf(facing);
      if (idx === FACING_ORDER.length - 1) {
        if (!open && half === 'bottom') return { facing: 'n', half: 'top' };
        if (!open && half === 'top') return { facing: 'n', open: true };
        return { facing: 'n', half: 'bottom' };
      }
      return open ? { facing: FACING_ORDER[idx + 1], open: true } : { facing: FACING_ORDER[idx + 1], half };
    }
    case 'slab': {
      const half = state?.half ?? 'bottom';
      const idx = SLAB_ORDER.indexOf(half);
      return { half: SLAB_ORDER[(idx + 1) % SLAB_ORDER.length] };
    }
    case 'pillar': {
      const axis = state?.axis ?? 'y';
      const idx = AXIS_ORDER.indexOf(axis);
      return { axis: AXIS_ORDER[(idx + 1) % AXIS_ORDER.length] };
    }
    case 'lantern':
      return { hanging: !(state?.hanging ?? false) };
    case 'door':
    case 'fence_gate':
    case 'bed':
    case 'torch':
    case 'button':
    case 'ladder':
    case 'sign': {
      const facing = state?.facing ?? 'n';
      const idx = FACING_ORDER.indexOf(facing);
      return { ...state, facing: FACING_ORDER[(idx + 1) % FACING_ORDER.length] };
    }
    case 'cube': {
      if (state?.facing) {
        const idx = FACING_ORDER.indexOf(state.facing);
        return { ...state, facing: FACING_ORDER[(idx + 1) % FACING_ORDER.length] };
      }
      return state;
    }
    default:
      return state;
  }
}

export function formatVoxelStatePt(blockId: string, state?: VoxelState): string {
  const def = getBlockDef(blockId);
  const parts: string[] = [];
  const facingMap: Record<Facing, string> = {
    n: 'Norte',
    s: 'Sul',
    e: 'Leste',
    w: 'Oeste',
  };
  if (state?.facing) parts.push(facingMap[state.facing]);
  if (def.shape === 'stairs') {
    parts.push(state?.half === 'top' ? 'Invertida' : 'Normal');
  } else if (def.shape === 'trapdoor') {
    parts.push(state?.open ? 'Vertical (aberto)' : state?.half === 'top' ? 'Topo' : 'Base');
  } else if (def.shape === 'slab') {
    if (state?.half === 'top') parts.push('Superior');
    else if (state?.half === 'double') parts.push('Dupla');
    else parts.push('Inferior');
  } else if (def.shape === 'pillar') {
    const axisLabel =
      state?.axis === 'x' ? 'Deitado (X)' : state?.axis === 'z' ? 'Deitado (Z)' : 'Vertical';
    parts.push(axisLabel);
  } else if (def.shape === 'lantern') {
    parts.push(state?.hanging ? 'Pendurada' : 'Apoiada');
  } else if (def.shape === 'door' && state?.part) {
    parts.push(state.part === 'upper' ? 'Parte superior' : 'Parte inferior');
  }
  return parts.join(' · ');
}
