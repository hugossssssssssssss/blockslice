import * as THREE from 'three';
import { getBlockDef } from '../data/catalog';
import { voxelKey } from '../data/blueprint';
import type { TextureLibrary } from './textures';
import type {
  BlockDef,
  BlockShape,
  Dimensions,
  Facing,
  ResolvedVoxel,
} from '../types/blueprint';
import type { SliceMode } from '../state/useBuildStore';

export interface NeighborMask {
  n: boolean;
  s: boolean;
  e: boolean;
  w: boolean;
}

export type LayerVisibilityMode = 'active' | 'below' | 'ghost' | 'hidden';

const CONNECTOR_SOLID_SHAPES = new Set<BlockShape>(['cube', 'pillar', 'stairs']);

function canConnectTo(neighborShape: BlockShape, selfShape: BlockShape): boolean {
  if (CONNECTOR_SOLID_SHAPES.has(neighborShape)) return true;
  if (selfShape === 'fence') {
    return neighborShape === 'fence' || neighborShape === 'fence_gate';
  }
  if (selfShape === 'wall') {
    return neighborShape === 'wall' || neighborShape === 'fence_gate';
  }
  if (selfShape === 'pane') {
    return neighborShape === 'pane';
  }
  return false;
}

export function computeNeighborMask(
  voxels: Map<string, ResolvedVoxel>,
  x: number,
  y: number,
  z: number,
  shape: BlockShape,
): NeighborMask {
  const check = (nx: number, nz: number): boolean => {
    const neighbor = voxels.get(voxelKey(nx, y, nz));
    if (!neighbor) return false;
    return canConnectTo(getBlockDef(neighbor.blockId).shape, shape);
  };
  return {
    n: check(x, z - 1),
    s: check(x, z + 1),
    e: check(x + 1, z),
    w: check(x - 1, z),
  };
}

export function getLayerVisibilityMode(
  layerY: number,
  currentY: number,
  sliceMode: SliceMode,
): LayerVisibilityMode {
  if (sliceMode === 'full') return 'active';
  if (layerY === currentY) return 'active';
  if (sliceMode === 'layer') {
    return layerY === currentY - 1 ? 'ghost' : 'hidden';
  }
  // accumulated
  return layerY < currentY ? 'below' : 'hidden';
}

export function resolveLayersToRebuild(
  dirtyLayers: number[] | 'all',
  existingLayerCount: number,
  totalHeight: number,
): number[] {
  if (dirtyLayers === 'all' || existingLayerCount === 0) {
    return Array.from({ length: totalHeight }, (_, i) => i);
  }
  return dirtyLayers;
}

function facingToYaw(facing: Facing | undefined): number {
  // Base orientation faces North (-Z)
  switch (facing) {
    case 'e':
      return -Math.PI / 2;
    case 's':
      return Math.PI;
    case 'w':
      return Math.PI / 2;
    case 'n':
    default:
      return 0;
  }
}

// Flyweight geometry pool (shared, never disposed per voxel)
const GEO_CACHE = new Map<string, THREE.BufferGeometry>();

function getBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const k = `b:${w}:${h}:${d}`;
  let geo = GEO_CACHE.get(k) as THREE.BoxGeometry | undefined;
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    GEO_CACHE.set(k, geo);
  }
  return geo;
}

function getPlane(w: number, h: number): THREE.PlaneGeometry {
  const k = `p:${w}:${h}`;
  let geo = GEO_CACHE.get(k) as THREE.PlaneGeometry | undefined;
  if (!geo) {
    geo = new THREE.PlaneGeometry(w, h);
    GEO_CACHE.set(k, geo);
  }
  return geo;
}

function tagMesh(mesh: THREE.Mesh, voxel: ResolvedVoxel): THREE.Mesh {
  mesh.userData = {
    voxelKey: voxelKey(voxel.x, voxel.y, voxel.z),
    blockId: voxel.blockId,
    layerY: voxel.y,
  };
  return mesh;
}

export function buildVoxelMeshGroup(
  voxel: ResolvedVoxel,
  def: BlockDef,
  neighbors: NeighborMask,
  textures: TextureLibrary,
): THREE.Object3D {
  const group = new THREE.Group();
  const mats = textures.getThreeMaterialSet(voxel.blockId);
  const state = voxel.state;

  const addBox = (
    w: number,
    h: number,
    d: number,
    px = 0,
    py = 0,
    pz = 0,
    parent: THREE.Object3D = group,
  ) => {
    const mesh = tagMesh(new THREE.Mesh(getBox(w, h, d), mats), voxel);
    mesh.position.set(px, py, pz);
    parent.add(mesh);
    return mesh;
  };

  switch (def.shape) {
    case 'slab': {
      const half = state?.half ?? 'bottom';
      if (half === 'double') {
        addBox(1, 1, 1);
      } else if (half === 'top') {
        addBox(1, 0.5, 1, 0, 0.25, 0);
      } else {
        addBox(1, 0.5, 1, 0, -0.25, 0);
      }
      break;
    }

    case 'stairs': {
      // Base stair ascends toward North (-Z): high back half sits at -Z (z = -0.25)
      const inner = new THREE.Group();
      const isTop = state?.half === 'top';
      if (isTop) {
        addBox(1, 0.5, 1, 0, 0.25, 0, inner);
        addBox(1, 0.5, 0.5, 0, -0.25, -0.25, inner);
      } else {
        addBox(1, 0.5, 1, 0, -0.25, 0, inner);
        addBox(1, 0.5, 0.5, 0, 0.25, -0.25, inner);
      }
      inner.rotation.y = facingToYaw(state?.facing);
      group.add(inner);
      break;
    }

    case 'pillar': {
      const mesh = addBox(1, 1, 1);
      if (state?.axis === 'x') mesh.rotation.z = Math.PI / 2;
      else if (state?.axis === 'z') mesh.rotation.x = Math.PI / 2;
      break;
    }

    case 'fence': {
      addBox(0.25, 1, 0.25);
      const armH = 0.14;
      const armW = 0.12;
      if (neighbors.n) {
        addBox(armW, armH, 0.375, 0, 0.25, -0.3125);
        addBox(armW, armH, 0.375, 0, -0.15, -0.3125);
      }
      if (neighbors.s) {
        addBox(armW, armH, 0.375, 0, 0.25, 0.3125);
        addBox(armW, armH, 0.375, 0, -0.15, 0.3125);
      }
      if (neighbors.e) {
        addBox(0.375, armH, armW, 0.3125, 0.25, 0);
        addBox(0.375, armH, armW, 0.3125, -0.15, 0);
      }
      if (neighbors.w) {
        addBox(0.375, armH, armW, -0.3125, 0.25, 0);
        addBox(0.375, armH, armW, -0.3125, -0.15, 0);
      }
      break;
    }

    case 'fence_gate': {
      const inner = new THREE.Group();
      addBox(0.14, 0.72, 0.14, -0.43, -0.02, 0, inner);
      addBox(0.14, 0.72, 0.14, 0.43, -0.02, 0, inner);
      addBox(0.76, 0.56, 0.12, 0, -0.02, 0, inner);
      inner.rotation.y = facingToYaw(state?.facing);
      group.add(inner);
      break;
    }

    case 'wall': {
      const straightNS = neighbors.n && neighbors.s && !neighbors.e && !neighbors.w;
      const straightEW = neighbors.e && neighbors.w && !neighbors.n && !neighbors.s;
      if (!straightNS && !straightEW) {
        addBox(0.5, 1, 0.5);
      }
      if (neighbors.n) addBox(0.36, 0.85, 0.5, 0, -0.075, -0.25);
      if (neighbors.s) addBox(0.36, 0.85, 0.5, 0, -0.075, 0.25);
      if (neighbors.e) addBox(0.5, 0.85, 0.36, 0.25, -0.075, 0);
      if (neighbors.w) addBox(0.5, 0.85, 0.36, -0.25, -0.075, 0);
      break;
    }

    case 'pane': {
      const any = neighbors.n || neighbors.s || neighbors.e || neighbors.w;
      if (!any) {
        addBox(0.14, 1, 0.14);
      } else {
        addBox(0.12, 1, 0.12);
        if (neighbors.n) addBox(0.12, 1, 0.44, 0, 0, -0.28);
        if (neighbors.s) addBox(0.12, 1, 0.44, 0, 0, 0.28);
        if (neighbors.e) addBox(0.44, 1, 0.12, 0.28, 0, 0);
        if (neighbors.w) addBox(0.44, 1, 0.12, -0.28, 0, 0);
      }
      break;
    }

    case 'door': {
      const inner = new THREE.Group();
      addBox(1, 1, 0.18, 0, 0, -0.41, inner);
      inner.rotation.y = facingToYaw(state?.facing);
      group.add(inner);
      break;
    }

    case 'trapdoor': {
      const inner = new THREE.Group();
      const yPos = state?.half === 'top' ? 0.41 : -0.41;
      addBox(1, 0.18, 1, 0, yPos, 0, inner);
      inner.rotation.y = facingToYaw(state?.facing);
      group.add(inner);
      break;
    }

    case 'lantern': {
      const hanging = Boolean(state?.hanging);
      const bodyY = hanging ? -0.05 : -0.24;
      addBox(0.38, 0.48, 0.38, 0, bodyY, 0);
      addBox(0.24, 0.1, 0.24, 0, bodyY + 0.29, 0);
      if (hanging) {
        addBox(0.08, 0.32, 0.08, 0, 0.34, 0);
      }
      break;
    }

    case 'torch': {
      addBox(0.14, 0.62, 0.14, 0, -0.19, 0);
      break;
    }

    case 'carpet': {
      addBox(1, 0.08, 1, 0, -0.46, 0);
      break;
    }

    case 'bed': {
      const inner = new THREE.Group();
      addBox(0.96, 0.38, 0.96, 0, -0.18, 0, inner);
      addBox(0.16, 0.2, 0.16, -0.38, -0.4, -0.38, inner);
      addBox(0.16, 0.2, 0.16, 0.38, -0.4, -0.38, inner);
      addBox(0.16, 0.2, 0.16, -0.38, -0.4, 0.38, inner);
      addBox(0.16, 0.2, 0.16, 0.38, -0.4, 0.38, inner);
      inner.rotation.y = facingToYaw(state?.facing);
      group.add(inner);
      break;
    }

    case 'cross': {
      const mat = mats[0];
      const p1 = tagMesh(new THREE.Mesh(getPlane(0.85, 0.85), mat), voxel);
      p1.rotation.y = Math.PI / 4;
      p1.position.y = -0.075;
      const p2 = tagMesh(new THREE.Mesh(getPlane(0.85, 0.85), mat), voxel);
      p2.rotation.y = -Math.PI / 4;
      p2.position.y = -0.075;
      group.add(p1, p2);
      break;
    }

    case 'cube':
    default: {
      const mesh = addBox(1, 1, 1);
      if (state?.facing) {
        mesh.rotation.y = facingToYaw(state.facing);
      }
      break;
    }
  }

  return group;
}

const TEMP_MATRIX = new THREE.Matrix4();

export function buildLayerGroup(
  layerVoxels: ResolvedVoxel[],
  allVoxels: Map<string, ResolvedVoxel>,
  dimensions: Dimensions,
  textures: TextureLibrary,
): THREE.Group {
  const group = new THREE.Group();
  const offsetX = dimensions.x / 2 - 0.5;
  const offsetZ = dimensions.z / 2 - 0.5;

  const cubeBuckets = new Map<string, ResolvedVoxel[]>();

  for (const voxel of layerVoxels) {
    const def = getBlockDef(voxel.blockId);
    if (def.shape === 'cube' && !voxel.state?.facing) {
      let list = cubeBuckets.get(voxel.blockId);
      if (!list) {
        list = [];
        cubeBuckets.set(voxel.blockId, list);
      }
      list.push(voxel);
      continue;
    }

    const neighbors =
      def.shape === 'fence' || def.shape === 'wall' || def.shape === 'pane'
        ? computeNeighborMask(allVoxels, voxel.x, voxel.y, voxel.z, def.shape)
        : { n: false, s: false, e: false, w: false };

    const obj = buildVoxelMeshGroup(voxel, def, neighbors, textures);
    obj.position.set(voxel.x - offsetX, voxel.y + 0.5, voxel.z - offsetZ);
    group.add(obj);
  }

  const unitBox = getBox(1, 1, 1);
  for (const [blockId, list] of cubeBuckets.entries()) {
    const mats = textures.getThreeMaterialSet(blockId);
    const inst = new THREE.InstancedMesh(unitBox, mats, list.length);
    const keys: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      TEMP_MATRIX.makeTranslation(v.x - offsetX, v.y + 0.5, v.z - offsetZ);
      inst.setMatrixAt(i, TEMP_MATRIX);
      keys.push(voxelKey(v.x, v.y, v.z));
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.userData = {
      blockId,
      voxelKeys: keys,
      isInstancedCube: true,
    };
    group.add(inst);
  }

  return group;
}
