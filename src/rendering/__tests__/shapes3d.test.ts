import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getBlockDef } from '../../data/catalog';
import { voxelKey } from '../../data/blueprint';
import { TextureLibrary } from '../textures';
import {
  buildLayerGroup,
  buildVoxelMeshGroup,
  buildWholeBuildGroup,
  computeNeighborMask,
  computeStairShape,
  computeVoxelOcclusion,
  getLayerVisibilityMode,
  resolveLayersToRebuild,
} from '../shapes3d';
import type { ResolvedVoxel, VoxelState } from '../../types/blueprint';

describe('shapes3d geometry and layer visibility', () => {
  it('builds valid non-empty Three.js meshes inside unit bounds for all shapes and fallback', () => {
    const textures = new TextureLibrary();
    const cases: Array<[string, VoxelState?]> = [
      ['minecraft:cobblestone'],
      ['minecraft:spruce_slab', { half: 'bottom' }],
      ['minecraft:spruce_slab', { half: 'top' }],
      ['minecraft:spruce_slab', { half: 'double' }],
      ['minecraft:spruce_stairs', { facing: 'n', half: 'bottom' }],
      ['minecraft:spruce_stairs', { facing: 'e', half: 'top' }],
      ['minecraft:spruce_stairs', { facing: 's', half: 'bottom' }],
      ['minecraft:spruce_stairs', { facing: 'w', half: 'top' }],
      ['minecraft:oak_log', { axis: 'y' }],
      ['minecraft:oak_log', { axis: 'x' }],
      ['minecraft:oak_log', { axis: 'z' }],
      ['minecraft:oak_fence'],
      ['minecraft:oak_fence_gate', { facing: 'e' }],
      ['minecraft:stone_brick_wall'],
      ['minecraft:glass_pane'],
      ['minecraft:spruce_door', { facing: 's', part: 'lower' }],
      ['minecraft:oak_trapdoor', { facing: 'n', half: 'top' }],
      ['minecraft:lantern', { hanging: false }],
      ['minecraft:lantern', { hanging: true }],
      ['minecraft:torch'],
      ['minecraft:red_carpet'],
      ['minecraft:red_bed', { facing: 'e', part: 'head' }],
      ['minecraft:poppy'],
      ['minecraft:unknown_future_cube'],
    ];

    for (const [blockId, state] of cases) {
      const def = getBlockDef(blockId);
      const voxel: ResolvedVoxel = { x: 0, y: 0, z: 0, blockId, state };
      const obj = buildVoxelMeshGroup(
        voxel,
        def,
        { n: true, s: false, e: true, w: false },
        textures,
      );
      let meshCount = 0;
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          meshCount++;
          expect(child.userData.blockId).toBe(blockId);
          expect(child.userData.voxelKey).toBe('0,0,0');
        }
      });
      expect(meshCount).toBeGreaterThan(0);

      const box = new THREE.Box3().setFromObject(obj);
      expect(box.min.x).toBeGreaterThanOrEqual(-0.55);
      expect(box.max.x).toBeLessThanOrEqual(0.55);
      expect(box.min.y).toBeGreaterThanOrEqual(-0.55);
      expect(box.max.y).toBeLessThanOrEqual(0.55);
      expect(box.min.z).toBeGreaterThanOrEqual(-0.55);
      expect(box.max.z).toBeLessThanOrEqual(0.55);
    }

    textures.dispose();
  });

  it('computes neighbor mask connecting fences/walls/panes to solid blocks and matching connectors', () => {
    const map = new Map<string, ResolvedVoxel>();
    const add = (x: number, y: number, z: number, blockId: string) =>
      map.set(voxelKey(x, y, z), { x, y, z, blockId });

    add(2, 1, 2, 'minecraft:oak_fence');
    add(2, 1, 1, 'minecraft:cobblestone'); // North solid -> connect
    add(3, 1, 2, 'minecraft:spruce_fence'); // East fence -> connect
    add(2, 1, 3, 'minecraft:torch'); // South torch -> ignore
    // West empty -> ignore

    const mask = computeNeighborMask(map, 2, 1, 2, 'fence');
    expect(mask).toEqual({ n: true, e: true, s: false, w: false });
  });

  it('resolves layer visibility modes accurately for accumulated, layer, and full', () => {
    expect(getLayerVisibilityMode(4, 4, 'accumulated')).toBe('active');
    expect(getLayerVisibilityMode(2, 4, 'accumulated')).toBe('below');
    expect(getLayerVisibilityMode(5, 4, 'accumulated')).toBe('hidden');

    expect(getLayerVisibilityMode(4, 4, 'layer')).toBe('active');
    expect(getLayerVisibilityMode(3, 4, 'layer')).toBe('ghost');
    expect(getLayerVisibilityMode(2, 4, 'layer')).toBe('hidden');
    expect(getLayerVisibilityMode(5, 4, 'layer')).toBe('hidden');

    expect(getLayerVisibilityMode(0, 4, 'full')).toBe('active');
    expect(getLayerVisibilityMode(9, 4, 'full')).toBe('active');
  });

  it('resolves layers to rebuild as all when controller has no built layers yet (Issue #1)', () => {
    expect(resolveLayersToRebuild([2], 0, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(resolveLayersToRebuild([2], 10, 10)).toEqual([2]);
    expect(resolveLayersToRebuild('all', 10, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('batches cubes AND stairs/slabs/walls per blockId into InstancedMesh with exact voxelKey mapping', () => {
    const textures = new TextureLibrary();
    const voxels = new Map<string, ResolvedVoxel>();
    const list: ResolvedVoxel[] = [
      { x: 0, y: 2, z: 0, blockId: 'minecraft:calcite' },
      { x: 1, y: 2, z: 0, blockId: 'minecraft:calcite' },
      { x: 2, y: 2, z: 0, blockId: 'minecraft:calcite' },
      { x: 3, y: 2, z: 0, blockId: 'minecraft:stone_brick_stairs', state: { facing: 'n', half: 'bottom' } },
    ];
    for (const v of list) voxels.set(voxelKey(v.x, v.y, v.z), v);

    const group = buildLayerGroup(list, voxels, { x: 10, y: 10, z: 10 }, textures);
    const instanced: THREE.InstancedMesh[] = [];
    group.traverse((child) => {
      if ((child as THREE.InstancedMesh).isInstancedMesh) {
        instanced.push(child as THREE.InstancedMesh);
      }
    });
    expect(instanced.length).toBe(2);
    const calciteInst = instanced.find((m) => m.userData.blockId === 'minecraft:calcite')!;
    const stairsInst = instanced.find((m) => m.userData.blockId === 'minecraft:stone_brick_stairs')!;
    expect(calciteInst.count).toBe(3);
    expect(calciteInst.userData.voxelKeys).toEqual(['0,2,0', '1,2,0', '2,2,0']);
    expect(calciteInst.instanceColor).not.toBeNull();
    expect(stairsInst.count).toBe(2);
    expect(stairsInst.userData.voxelKeys).toEqual(['3,2,0', '3,2,0']);

    textures.dispose();
  });

  it('renders open vertical trapdoors flush against the hinge wall and dedicated detail shapes', () => {
    const textures = new TextureLibrary();
    const def = getBlockDef('minecraft:spruce_trapdoor');
    const closedObj = buildVoxelMeshGroup(
      { x: 0, y: 0, z: 0, blockId: 'minecraft:spruce_trapdoor', state: { facing: 's', half: 'top' } },
      def,
      { n: false, s: false, e: false, w: false },
      textures,
    );
    const openObj = buildVoxelMeshGroup(
      { x: 0, y: 0, z: 0, blockId: 'minecraft:spruce_trapdoor', state: { facing: 's', open: true } },
      def,
      { n: false, s: false, e: false, w: false },
      textures,
    );
    const closedBox = new THREE.Box3().setFromObject(closedObj);
    const openBox = new THREE.Box3().setFromObject(openObj);
    // Closed trapdoor is thin on Y; open vertical trapdoor spans full Y height and sits near -Z edge
    expect(closedBox.max.y - closedBox.min.y).toBeLessThan(0.25);
    expect(openBox.max.y - openBox.min.y).toBeGreaterThan(0.9);
    expect(openBox.max.z).toBeLessThan(-0.2);

    // Verify dedicated pro-builder shapes exist and stay in unit bounds
    for (const id of [
      'minecraft:spruce_button',
      'minecraft:chain',
      'minecraft:ladder',
      'minecraft:flower_pot',
      'minecraft:campfire',
      'minecraft:spruce_sign',
    ]) {
      const bdef = getBlockDef(id);
      const obj = buildVoxelMeshGroup(
        { x: 0, y: 0, z: 0, blockId: id, state: { facing: 's' } },
        bdef,
        { n: false, s: false, e: false, w: false },
        textures,
      );
      const box = new THREE.Box3().setFromObject(obj);
      expect(box.isEmpty()).toBe(false);
      expect(box.min.x).toBeGreaterThanOrEqual(-0.55);
      expect(box.max.x).toBeLessThanOrEqual(0.55);
    }
    textures.dispose();
  });

  it('auto-detects inner/outer corner stairs and darkens recessed voxels with ambient occlusion', () => {
    const map = new Map<string, ResolvedVoxel>();
    const add = (x: number, y: number, z: number, blockId: string, state?: VoxelState) =>
      map.set(voxelKey(x, y, z), { x, y, z, blockId, state });

    // Outer corner: self faces N (-Z), stair at N (z-1) faces W (-X) -> outer_left
    const self: ResolvedVoxel = {
      x: 5,
      y: 2,
      z: 5,
      blockId: 'minecraft:red_nether_brick_stairs',
      state: { facing: 'n', half: 'bottom' },
    };
    map.set(voxelKey(5, 2, 5), self);
    add(5, 2, 4, 'minecraft:red_nether_brick_stairs', { facing: 'w', half: 'bottom' });
    expect(computeStairShape(map, self)).toBe('outer_left');

    // AO: exposed block vs tucked block surrounded by overhanging/adjacent solids
    const aoMap = new Map<string, ResolvedVoxel>();
    aoMap.set(voxelKey(0, 5, 0), { x: 0, y: 5, z: 0, blockId: 'minecraft:calcite' });
    const exposedAo = computeVoxelOcclusion(aoMap, 0, 5, 0);

    // Recessed pocket: surrounded on top, back, left, right, and upper-front overhang
    for (const [bx, by, bz] of [
      [5, 5, 5],
      [5, 6, 5],
      [4, 5, 5],
      [6, 5, 5],
      [5, 5, 4],
      [4, 6, 5],
      [6, 6, 5],
      [5, 6, 6],
    ]) {
      aoMap.set(voxelKey(bx, by, bz), { x: bx, y: by, z: bz, blockId: 'minecraft:stone_bricks' });
    }
    const recessedAo = computeVoxelOcclusion(aoMap, 5, 5, 5);
    expect(exposedAo).toBeGreaterThanOrEqual(0.95);
    expect(recessedAo).toBeLessThanOrEqual(0.78);
  });

  it('builds face-culled single-mesh geometry for opaque cubes eliminating all interior faces', () => {
    const textures = new TextureLibrary();
    const voxels = new Map<string, ResolvedVoxel>();
    // Solid 3x3x3 cobblestone cube: only 6 * 9 = 54 outer faces should be emitted (vs 162 unculled!)
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        for (let z = 0; z < 3; z++) {
          voxels.set(voxelKey(x, y, z), { x, y, z, blockId: 'minecraft:cobblestone' });
        }
      }
    }
    const group = buildWholeBuildGroup(voxels, { x: 5, y: 5, z: 5 }, textures);
    const meshes: THREE.Mesh[] = [];
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) meshes.push(c as THREE.Mesh);
    });
    expect(meshes).toHaveLength(1);
    expect(meshes[0].userData.ownsGeometry).toBe(true);
    expect(meshes[0].userData.faceVoxelKeys).toHaveLength(54);
    expect(meshes[0].geometry.getAttribute('color')).toBeDefined();
    expect(Array.isArray(meshes[0].material)).toBe(false);
    expect((meshes[0].material as THREE.MeshLambertMaterial).vertexColors).toBe(true);
    meshes[0].geometry.dispose();
    textures.dispose();
  });
});
