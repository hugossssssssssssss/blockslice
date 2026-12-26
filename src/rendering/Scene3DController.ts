import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getVoxelsForLayer } from '../data/blueprint';
import { getSharedTextureLibrary, type TextureLibrary } from './textures';
import {
  buildLayerGroup,
  getLayerVisibilityMode,
  resolveLayersToRebuild,
} from './shapes3d';
import type { Dimensions, ResolvedVoxel } from '../types/blueprint';
import type { SliceMode } from '../state/useBuildStore';

type MaterialVariant = 'normal' | 'below' | 'ghost' | 'dimmed' | 'highlighted';

export interface Scene3DCallbacks {
  onVoxelTap: (key: string | null, clientPos: { x: number; y: number }) => void;
}

export class Scene3DController {
  private container: HTMLElement;
  private callbacks: Scene3DCallbacks;
  private textures: TextureLibrary;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private buildRoot: THREE.Group;
  private floorGroup: THREE.Group;
  private layerGroups = new Map<number, THREE.Group>();
  private variantCache = new Map<string, THREE.MeshLambertMaterial[]>();
  private dimensions: Dimensions = { x: 11, y: 10, z: 11 };
  private currentY = 0;
  private sliceMode: SliceMode = 'accumulated';
  private highlightedBlockId: string | null = null;
  private rafId = 0;
  private resizeObserver: ResizeObserver | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private disposed = false;

  constructor(container: HTMLElement, callbacks: Scene3DCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.textures = getSharedTextureLibrary();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0B0E14');

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 600);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Crisp Minecraft-inspired 3-face studio lighting so arches, overhangs & reliefs show strong depth
    const hemi = new THREE.HemisphereLight('#f2f6ff', '#242d3f', 1.0);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff6e6', 1.38);
    keyLight.position.set(-22, 42, 30);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#9bbdf2', 0.48);
    fillLight.position.set(24, 14, -22);
    this.scene.add(fillLight);

    this.floorGroup = new THREE.Group();
    this.buildRoot = new THREE.Group();
    this.scene.add(this.floorGroup);
    this.scene.add(this.buildRoot);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 240;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    }

    this.rebuildFloor();
    this.setCameraPreset('iso');
    this.animate();
  }

  private getVariantMaterials(
    blockId: string,
    variant: MaterialVariant,
  ): THREE.MeshLambertMaterial[] {
    if (variant === 'normal') return this.textures.getThreeMaterialSet(blockId);

    const key = `${blockId}:${variant}`;
    const cached = this.variantCache.get(key);
    if (cached) return cached;

    const base = this.textures.getThreeMaterialSet(blockId);
    const cloned = base.map((m) => {
      const c = m.clone();
      if (variant === 'below') {
        c.color = new THREE.Color('#b6c2d4');
      } else if (variant === 'ghost') {
        c.transparent = true;
        c.opacity = 0.22;
        c.depthWrite = false;
        c.color = new THREE.Color('#94a3b8');
      } else if (variant === 'dimmed') {
        c.transparent = true;
        c.opacity = 0.3;
        c.color = new THREE.Color('#7c8799');
      } else if (variant === 'highlighted') {
        c.emissive = new THREE.Color('#38BDF8');
        c.emissiveIntensity = 0.55;
      }
      c.needsUpdate = true;
      return c;
    });
    this.variantCache.set(key, cloned);
    return cloned;
  }

  private makeCompassSprite(label: string, color: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(19, 24, 34, 0.86)';
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = 'bold 28px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 32, 34);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.2, 1.2, 1);
    return sprite;
  }

  private rebuildFloor(): void {
    while (this.floorGroup.children.length > 0) {
      const child = this.floorGroup.children[0];
      this.floorGroup.remove(child);
      if ((child as THREE.Sprite).isSprite) {
        const s = child as THREE.Sprite;
        s.material.map?.dispose();
        s.material.dispose();
      }
    }

    const size = Math.max(this.dimensions.x, this.dimensions.z) + 4;
    const grid = new THREE.GridHelper(size, size, '#334155', '#1b2434');
    grid.position.set(0, 0.005, 0);
    this.floorGroup.add(grid);

    const halfX = this.dimensions.x / 2 + 1.4;
    const halfZ = this.dimensions.z / 2 + 1.4;
    const n = this.makeCompassSprite('N', '#38BDF8');
    n.position.set(0, 0.3, -halfZ);
    const s = this.makeCompassSprite('S', '#94A3B8');
    s.position.set(0, 0.3, halfZ);
    const e = this.makeCompassSprite('L', '#94A3B8');
    e.position.set(halfX, 0.3, 0);
    const w = this.makeCompassSprite('O', '#94A3B8');
    w.position.set(-halfX, 0.3, 0);
    this.floorGroup.add(n, s, e, w);
  }

  setDimensions(dims: Dimensions): void {
    this.dimensions = dims;
    this.rebuildFloor();
    this.setCameraPreset('iso');
  }

  private disposeLayerGroup(group: THREE.Group): void {
    group.traverse((child) => {
      if ((child as THREE.InstancedMesh).isInstancedMesh) {
        (child as THREE.InstancedMesh).dispose();
      }
    });
  }

  syncVoxels(voxels: Map<string, ResolvedVoxel>, dirtyLayers: number[] | 'all' = 'all'): void {
    const isFull = dirtyLayers === 'all' || this.layerGroups.size === 0;
    const layersToRebuild = resolveLayersToRebuild(
      dirtyLayers,
      this.layerGroups.size,
      this.dimensions.y,
    );

    if (isFull) {
      for (const grp of this.layerGroups.values()) {
        this.disposeLayerGroup(grp);
        this.buildRoot.remove(grp);
      }
      this.layerGroups.clear();
    }

    for (const y of layersToRebuild) {
      const old = this.layerGroups.get(y);
      if (old) {
        this.disposeLayerGroup(old);
        this.buildRoot.remove(old);
      }

      const layerVoxels = getVoxelsForLayer(voxels, y);
      const group = buildLayerGroup(layerVoxels, voxels, this.dimensions, this.textures);
      group.name = `layer-${y}`;

      this.layerGroups.set(y, group);
      this.buildRoot.add(group);
    }

    this.applySliceAndHighlight();
  }

  setSliceState(
    currentY: number,
    sliceMode: SliceMode,
    highlightedBlockId: string | null,
  ): void {
    this.currentY = currentY;
    this.sliceMode = sliceMode;
    this.highlightedBlockId = highlightedBlockId;
    this.applySliceAndHighlight();
  }

  private applySliceAndHighlight(): void {
    for (const [y, group] of this.layerGroups.entries()) {
      const mode = getLayerVisibilityMode(y, this.currentY, this.sliceMode);
      group.visible = mode !== 'hidden';
      if (!group.visible) continue;

      const isActiveLayer = mode === 'active';
      const hasHighlight = this.highlightedBlockId !== null;

      group.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const mesh = child as THREE.Mesh;
        const blockId = mesh.userData.blockId as string | undefined;
        if (!blockId) return;

        let variant: MaterialVariant = 'normal';
        if (mode === 'ghost') {
          variant = 'ghost';
        } else if (mode === 'below') {
          variant = 'below';
        } else if (isActiveLayer && hasHighlight) {
          variant = blockId === this.highlightedBlockId ? 'highlighted' : 'dimmed';
        }

        const mats = this.getVariantMaterials(blockId, variant);
        mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
      });
    }
  }

  setCameraPreset(preset: 'iso' | 'front' | 'top' | 'reset'): void {
    const maxDim = Math.max(this.dimensions.x, this.dimensions.y, this.dimensions.z, 8);
    this.controls.maxDistance = Math.max(140, maxDim * 3);
    const dist = maxDim * 1.55;
    const targetY = Math.max(1.5, this.dimensions.y * 0.42);
    this.controls.target.set(0, targetY, 0);

    if (preset === 'front') {
      this.camera.position.set(0, targetY + dist * 0.22, dist * 1.12);
    } else if (preset === 'top') {
      this.camera.position.set(0, targetY + dist * 1.35, 0.01);
    } else {
      // iso / reset
      this.camera.position.set(dist * 0.85, targetY + dist * 0.68, dist * 0.92);
    }
    this.controls.update();
  }

  resize(): void {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handlePointerDown = (e: PointerEvent) => {
    if (!e.isPrimary) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (!e.isPrimary || !this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;
    if (Math.hypot(dx, dy) > 8) return; // Dragged camera, not a tap

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const visibleGroups = Array.from(this.layerGroups.entries())
      .filter(([y, grp]) => grp.visible && getLayerVisibilityMode(y, this.currentY, this.sliceMode) !== 'ghost')
      .map(([, grp]) => grp);

    const hits = this.raycaster.intersectObjects(visibleGroups, true);
    let key: string | null = null;
    for (const h of hits) {
      if (typeof h.object.userData?.voxelKey === 'string') {
        key = h.object.userData.voxelKey as string;
        break;
      }
      if (
        h.instanceId !== undefined &&
        Array.isArray(h.object.userData?.voxelKeys) &&
        typeof h.object.userData.voxelKeys[h.instanceId] === 'string'
      ) {
        key = h.object.userData.voxelKeys[h.instanceId] as string;
        break;
      }
    }
    this.callbacks.onVoxelTap(key, { x: e.clientX, y: e.clientY });
  };

  private animate = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.controls.dispose();

    for (const grp of this.layerGroups.values()) {
      this.disposeLayerGroup(grp);
    }
    this.layerGroups.clear();

    for (const set of this.variantCache.values()) {
      for (const m of set) m.dispose();
    }
    this.variantCache.clear();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
