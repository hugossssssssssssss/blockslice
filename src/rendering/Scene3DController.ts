import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getVoxelsForLayer } from '../data/blueprint';
import { getSharedTextureLibrary, type TextureLibrary } from './textures';
import {
  buildLayerGroup,
  buildWholeBuildGroup,
} from './shapes3d';
import {
  computeCameraPose,
  resolveAtmosphere,
  type CameraPresetId,
  type ResolvedAtmosphere,
} from './atmosphere';
import type {
  AtmosphereMode,
  BuildScenePreset,
  Dimensions,
  GroundStyle,
  ResolvedVoxel,
} from '../types/blueprint';
import type { SliceMode } from '../state/useBuildStore';

type MaterialVariant = 'normal' | 'below' | 'ghost' | 'dimmed' | 'highlighted';

export interface Scene3DStats {
  fps: number;
  calls: number;
  tris: number;
}

export interface Scene3DCallbacks {
  onVoxelTap: (key: string | null, clientPos: { x: number; y: number }) => void;
  onStats?: (stats: Scene3DStats) => void;
}

const CAMERA_FOV = 36;

export class Scene3DController {
  private container: HTMLElement;
  private callbacks: Scene3DCallbacks;
  private textures: TextureLibrary;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private skyBgTexture: THREE.CanvasTexture | null = null;
  private lastSkyKey = '';

  private buildRoot: THREE.Group;
  private floorGroup: THREE.Group;
  private fullBuildGroup: THREE.Group | null = null;
  private fullBuildDirty = true;
  private sliceDisplayGroup: THREE.Group | null = null;
  private lastSliceKey = '';
  private variantCache = new Map<string, THREE.MeshLambertMaterial | THREE.MeshLambertMaterial[]>();
  private cachedVoxels = new Map<string, ResolvedVoxel>();

  private dimensions: Dimensions = { x: 11, y: 10, z: 11 };
  private scenePreset: BuildScenePreset | undefined = undefined;
  private atmosphereMode: AtmosphereMode = 'photo';
  private resolvedAtmo: ResolvedAtmosphere;
  private currentY = 0;
  private sliceMode: SliceMode = 'full';
  private highlightedBlockId: string | null = null;

  private lastGroundKey = '';
  private rafId = 0;
  private frameCount = 0;
  private lastStatsTime = performance.now();
  private lastTapTime = 0;
  private resizeObserver: ResizeObserver | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private disposed = false;

  constructor(container: HTMLElement, callbacks: Scene3DCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.textures = getSharedTextureLibrary();
    this.resolvedAtmo = resolveAtmosphere('photo', undefined, 'full');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0B0E14');

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, w / h, 0.2, 700);

    // Lightweight, rock-solid mobile WebGL setup (no shadowMap, no toneMapping shader, no postprocessing)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    container.appendChild(canvas);

    // Clean 3-point Minecraft lighting (0 PointLights, 0 shadow passes)
    this.hemiLight = new THREE.HemisphereLight('#f2f6ff', '#242d3f', 1.0);
    this.hemiLight.position.set(0, 80, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff6e6', 1.6);
    this.keyLight.position.set(-22, 42, 30);
    this.scene.add(this.keyLight.target);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#9bbdf2', 0.48);
    this.fillLight.position.set(24, 14, -22);
    this.scene.add(this.fillLight);

    this.floorGroup = new THREE.Group();
    this.buildRoot = new THREE.Group();
    this.scene.add(this.floorGroup);
    this.scene.add(this.buildRoot);

    // Clean, unobstructed standard Three.js OrbitControls (NO blocking non-passive touch listeners!)
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.rotateSpeed = 0.75;
    this.controls.zoomSpeed = 1.1;
    this.controls.panSpeed = 0.65;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 280;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    // Only pointerdown + pointerup for tap inspection (exact pattern proven smooth in bba54ea)
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    }

    this.applyAtmosphere();
    this.setCameraPreset('photo');
    this.animate();
  }

  private animate = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    this.frameCount++;
    const now = performance.now();
    const elapsed = now - this.lastStatsTime;
    if (elapsed >= 1000) {
      const fps = Math.round((this.frameCount * 1000) / elapsed);
      this.frameCount = 0;
      this.lastStatsTime = now;
      this.callbacks.onStats?.({
        fps,
        calls: this.renderer.info.render.calls,
        tris: this.renderer.info.render.triangles,
      });
    }
  };

  private makeSkyGradientTexture(topHex: string, horizonHex: string, bottomHex: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0, topHex);
      grad.addColorStop(0.55, horizonHex);
      grad.addColorStop(1, bottomHex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 4, 128);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private clearVariantCache(): void {
    const disposed = new Set<THREE.Material>();
    for (const entry of this.variantCache.values()) {
      const arr = Array.isArray(entry) ? entry : [entry];
      for (const m of arr) {
        if (!disposed.has(m)) {
          disposed.add(m);
          m.dispose();
        }
      }
    }
    this.variantCache.clear();
  }

  private styleVariantClone(base: THREE.MeshLambertMaterial, variant: MaterialVariant): THREE.MeshLambertMaterial {
    const c = base.clone();
    if (variant === 'below') {
      c.color = new THREE.Color('#b6c2d4');
    } else if (variant === 'ghost') {
      c.transparent = true;
      c.opacity = 0.22;
      c.depthWrite = false;
      c.color = new THREE.Color('#94a3b8');
      c.emissive.setHex(0x000000);
      c.emissiveIntensity = 0;
    } else if (variant === 'dimmed') {
      c.transparent = true;
      c.opacity = 0.3;
      c.color = new THREE.Color('#7c8799');
      c.emissive.setHex(0x000000);
      c.emissiveIntensity = 0;
    } else if (variant === 'highlighted') {
      c.emissive = new THREE.Color('#38BDF8');
      c.emissiveIntensity = 0.65;
    }
    c.needsUpdate = true;
    return c;
  }

  private getVariantMaterial(
    blockId: string,
    variant: MaterialVariant,
    useVertexColors = false,
  ): THREE.MeshLambertMaterial | THREE.MeshLambertMaterial[] {
    if (variant === 'normal') return this.textures.getThreeMaterial(blockId, useVertexColors);

    const key = `${blockId}:${variant}:${useVertexColors ? 'vc' : 'std'}`;
    const cached = this.variantCache.get(key);
    if (cached) return cached;

    const base = this.textures.getThreeMaterial(blockId, useVertexColors);
    const result = Array.isArray(base)
      ? base.map((m) => this.styleVariantClone(m, variant))
      : this.styleVariantClone(base, variant);

    this.variantCache.set(key, result);
    return result;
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

  private makeGroundDioramaTexture(
    style: GroundStyle,
    centerHex: string,
    edgeHex: string,
  ): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const grad = ctx.createRadialGradient(cx, cx, size * 0.05, cx, cx, size * 0.49);
      const toRgba = (hex: string, a: number) => {
        const clean = hex.replace('#', '');
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        return `rgba(${r},${g},${b},${a})`;
      };
      if (style === 'gothic_mist') {
        grad.addColorStop(0, 'rgba(130,118,145,0.92)');
        grad.addColorStop(0.38, toRgba(centerHex, 0.82));
        grad.addColorStop(0.72, toRgba(edgeHex, 0.35));
        grad.addColorStop(1, toRgba(edgeHex, 0));
      } else {
        grad.addColorStop(0, toRgba(centerHex, 0.92));
        grad.addColorStop(0.55, toRgba(edgeHex, 0.65));
        grad.addColorStop(0.84, toRgba(edgeHex, 0.2));
        grad.addColorStop(1, toRgba(edgeHex, 0));
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private disposeFloorGroup(): void {
    while (this.floorGroup.children.length > 0) {
      const child = this.floorGroup.children[0];
      this.floorGroup.remove(child);
      if ((child as THREE.Sprite).isSprite) {
        const s = child as THREE.Sprite;
        s.material.map?.dispose();
        s.material.dispose();
      } else if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if ('map' in mat && mat.map) (mat.map as THREE.Texture).dispose();
          mat.dispose();
        }
      } else if ((child as THREE.LineSegments).isLineSegments) {
        const l = child as THREE.LineSegments;
        l.geometry.dispose();
        const mats = Array.isArray(l.material) ? l.material : [l.material];
        for (const mat of mats) mat.dispose();
      }
    }
  }

  private rebuildFloor(): void {
    const atmo = this.resolvedAtmo;
    const gKey = `${this.dimensions.x}x${this.dimensions.z}:${atmo.groundStyle}:${atmo.groundColor}:${atmo.groundEdgeColor}:${atmo.gridOpacity.toFixed(2)}`;
    if (gKey === this.lastGroundKey) return;
    this.lastGroundKey = gKey;

    this.disposeFloorGroup();

    const maxFootprint = Math.max(this.dimensions.x, this.dimensions.z);

    if (atmo.groundStyle !== 'none') {
      const discRadius = Math.max(18, maxFootprint * 1.28);
      const tex = this.makeGroundDioramaTexture(atmo.groundStyle, atmo.groundColor, atmo.groundEdgeColor);
      const discMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(discRadius, 28), discMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = -0.02;
      this.floorGroup.add(disc);
    }

    const gridSize = maxFootprint + 4;
    const grid = new THREE.GridHelper(
      gridSize,
      gridSize,
      atmo.presetId === 'clean' ? '#334155' : '#94a3b8',
      atmo.presetId === 'clean' ? '#1b2434' : '#64748b',
    );
    grid.position.set(0, 0.005, 0);
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const gm of gridMats) {
      gm.transparent = atmo.gridOpacity < 0.99;
      gm.opacity = atmo.gridOpacity;
      gm.depthWrite = false;
    }
    this.floorGroup.add(grid);

    const halfX = this.dimensions.x / 2 + 1.5;
    const halfZ = this.dimensions.z / 2 + 1.5;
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

  private applyAtmosphere(): void {
    const prevBoost = this.resolvedAtmo.emissiveBoost;
    const atmo = resolveAtmosphere(this.atmosphereMode, this.scenePreset, this.sliceMode);
    this.resolvedAtmo = atmo;

    // Fast 2D gradient background texture (zero ShaderMaterial SkyDome overdraw!)
    this.scene.fog = null;
    if (!atmo.showSkyDome) {
      this.scene.background = new THREE.Color('#0B0E14');
      this.lastSkyKey = 'clean';
    } else {
      const skyKey = `${atmo.skyTop}:${atmo.skyHorizon}:${atmo.skyBottom}`;
      if (skyKey !== this.lastSkyKey) {
        this.skyBgTexture?.dispose();
        this.skyBgTexture = this.makeSkyGradientTexture(atmo.skyTop, atmo.skyHorizon, atmo.skyBottom);
        this.lastSkyKey = skyKey;
      }
      this.scene.background = this.skyBgTexture;
    }

    this.hemiLight.color.set(atmo.hemiSky);
    this.hemiLight.groundColor.set(atmo.hemiGround);
    this.hemiLight.intensity = atmo.hemiIntensity;

    const span = Math.max(this.dimensions.x, this.dimensions.y, this.dimensions.z, 12);
    const dir = new THREE.Vector3(...atmo.sunDirection).normalize();
    const targetY = Math.max(1.5, this.dimensions.y * 0.42);
    this.keyLight.target.position.set(0, targetY, 0);
    this.keyLight.position.set(dir.x * span * 2, targetY + Math.max(0.25, dir.y) * span * 2, dir.z * span * 2);
    this.keyLight.color.set(atmo.sunColor);
    this.keyLight.intensity = atmo.sunIntensity * 0.92;

    this.fillLight.color.set(atmo.fillColor);
    this.fillLight.intensity = atmo.fillIntensity;

    if (Math.abs(prevBoost - atmo.emissiveBoost) >= 0.01) {
      this.textures.updateEmissiveBoost(atmo.emissiveBoost);
      this.clearVariantCache();
    }

    this.rebuildFloor();
  }

  setAtmosphereMode(mode: AtmosphereMode): void {
    this.atmosphereMode = mode;
    this.applyAtmosphere();
    this.applyMaterials();
  }

  setDimensions(dims: Dimensions, scenePreset?: BuildScenePreset): void {
    this.dimensions = dims;
    this.scenePreset = scenePreset;
    this.applyAtmosphere();
    this.setCameraPreset('photo');
  }

  private disposeGroup(group: THREE.Group): void {
    group.traverse((child) => {
      if ((child as THREE.InstancedMesh).isInstancedMesh) {
        (child as THREE.InstancedMesh).dispose();
      } else if ((child as THREE.Mesh).isMesh && child.userData?.ownsGeometry) {
        (child as THREE.Mesh).geometry.dispose();
      }
    });
  }

  private clearFullGroup(): void {
    if (this.fullBuildGroup) {
      this.disposeGroup(this.fullBuildGroup);
      this.buildRoot.remove(this.fullBuildGroup);
      this.fullBuildGroup = null;
    }
  }

  private clearSliceGroup(): void {
    if (this.sliceDisplayGroup) {
      this.disposeGroup(this.sliceDisplayGroup);
      this.buildRoot.remove(this.sliceDisplayGroup);
      this.sliceDisplayGroup = null;
      this.lastSliceKey = '';
    }
  }

  private ensureFullGroupBuilt(): void {
    if (!this.fullBuildDirty && this.fullBuildGroup) return;
    this.clearFullGroup();
    if (this.cachedVoxels.size === 0) return;
    this.fullBuildGroup = buildWholeBuildGroup(this.cachedVoxels, this.dimensions, this.textures);
    this.fullBuildGroup.name = 'whole-build';
    this.buildRoot.add(this.fullBuildGroup);
    this.fullBuildDirty = false;
  }

  /**
   * Batches accumulated / single-layer views into <= 55 draw calls total (vs 930 per-layer draws!),
   * keeping Camadas mode just as 60fps fast as Inteira mode!
   */
  private ensureSliceGroupBuilt(): void {
    const key = `${this.sliceMode}:${this.currentY}:${this.cachedVoxels.size}`;
    if (key === this.lastSliceKey && this.sliceDisplayGroup) return;
    this.clearSliceGroup();

    const container = new THREE.Group();
    container.name = 'slice-display';

    const activeVoxels = getVoxelsForLayer(this.cachedVoxels, this.currentY);
    if (activeVoxels.length > 0) {
      const activeGroup = buildLayerGroup(activeVoxels, this.cachedVoxels, this.dimensions, this.textures);
      activeGroup.userData.sliceRole = 'active';
      container.add(activeGroup);
    }

    if (this.sliceMode === 'layer' && this.currentY > 0) {
      const ghostVoxels = getVoxelsForLayer(this.cachedVoxels, this.currentY - 1);
      if (ghostVoxels.length > 0) {
        const ghostGroup = buildLayerGroup(ghostVoxels, this.cachedVoxels, this.dimensions, this.textures);
        ghostGroup.userData.sliceRole = 'ghost';
        container.add(ghostGroup);
      }
    } else if (this.sliceMode === 'accumulated' && this.currentY > 0) {
      const belowMap = new Map<string, ResolvedVoxel>();
      for (const [k, v] of this.cachedVoxels.entries()) {
        if (v.y < this.currentY) belowMap.set(k, v);
      }
      if (belowMap.size > 0) {
        const belowGroup = buildWholeBuildGroup(belowMap, this.dimensions, this.textures);
        belowGroup.userData.sliceRole = 'below';
        container.add(belowGroup);
      }
    }

    this.sliceDisplayGroup = container;
    this.lastSliceKey = key;
    this.buildRoot.add(container);
  }

  syncVoxels(voxels: Map<string, ResolvedVoxel>, _dirtyLayers: number[] | 'all' = 'all'): void {
    this.cachedVoxels = voxels;
    this.fullBuildDirty = true;
    this.lastSliceKey = '';

    if (this.sliceMode === 'full') {
      this.clearSliceGroup();
      this.ensureFullGroupBuilt();
    } else {
      this.clearFullGroup();
      this.ensureSliceGroupBuilt();
    }
    this.applyMaterials();
  }

  setSliceState(
    currentY: number,
    sliceMode: SliceMode,
    highlightedBlockId: string | null,
  ): void {
    const sliceModeChanged = this.sliceMode !== sliceMode;
    this.currentY = currentY;
    this.sliceMode = sliceMode;
    this.highlightedBlockId = highlightedBlockId;

    if (sliceMode === 'full') {
      this.clearSliceGroup();
      this.ensureFullGroupBuilt();
    } else {
      if (this.fullBuildGroup) this.fullBuildGroup.visible = false;
      this.ensureSliceGroupBuilt();
    }

    if (sliceModeChanged) {
      this.applyAtmosphere();
    }
    this.applyMaterials();
  }

  private applyMaterials(): void {
    const isFull = this.sliceMode === 'full';
    const hasHighlight = this.highlightedBlockId !== null;

    if (this.fullBuildGroup) {
      this.fullBuildGroup.visible = isFull;
      if (isFull) {
        this.fullBuildGroup.traverse((child) => {
          if (!(child as THREE.Mesh).isMesh) return;
          const mesh = child as THREE.Mesh;
          const blockId = mesh.userData.blockId as string | undefined;
          if (!blockId) return;
          const variant: MaterialVariant = !hasHighlight
            ? 'normal'
            : blockId === this.highlightedBlockId
              ? 'highlighted'
              : 'dimmed';
          mesh.material = this.getVariantMaterial(
            blockId,
            variant,
            Boolean(mesh.userData.usesVertexColors),
          );
        });
      }
    }

    if (this.sliceDisplayGroup) {
      this.sliceDisplayGroup.visible = !isFull;
      if (!isFull) {
        for (const sub of this.sliceDisplayGroup.children) {
          const role = sub.userData.sliceRole as 'active' | 'below' | 'ghost' | undefined;
          sub.traverse((child) => {
            if (!(child as THREE.Mesh).isMesh) return;
            const mesh = child as THREE.Mesh;
            const blockId = mesh.userData.blockId as string | undefined;
            if (!blockId) return;
            let variant: MaterialVariant = 'normal';
            if (role === 'ghost') variant = 'ghost';
            else if (role === 'below') variant = 'below';
            else if (role === 'active' && hasHighlight) {
              variant = blockId === this.highlightedBlockId ? 'highlighted' : 'dimmed';
            }
            mesh.material = this.getVariantMaterial(
              blockId,
              variant,
              Boolean(mesh.userData.usesVertexColors),
            );
          });
        }
      }
    }
  }

  setCameraPreset(preset: CameraPresetId): void {
    const pose = computeCameraPose(preset, this.dimensions, this.scenePreset, CAMERA_FOV);
    this.controls.minDistance = Math.max(5, Math.min(18, Math.min(this.dimensions.x, this.dimensions.z) * 0.4));
    this.controls.maxDistance = pose.maxDistance;
    this.controls.target.set(...pose.target);
    this.camera.position.set(...pose.position);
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
    if (Math.hypot(dx, dy) > 8) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const targets: THREE.Object3D[] = [];
    if (this.sliceMode === 'full' && this.fullBuildGroup) {
      targets.push(this.fullBuildGroup);
    } else if (this.sliceDisplayGroup) {
      for (const sub of this.sliceDisplayGroup.children) {
        if (sub.userData.sliceRole !== 'ghost') targets.push(sub);
      }
    }

    const hits = this.raycaster.intersectObjects(targets, true);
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
      if (
        typeof h.faceIndex === 'number' &&
        Array.isArray(h.object.userData?.faceVoxelKeys)
      ) {
        const quadIdx = Math.floor(h.faceIndex / 2);
        const fk = h.object.userData.faceVoxelKeys[quadIdx];
        if (typeof fk === 'string') {
          key = fk;
          break;
        }
      }
    }

    const now = performance.now();
    if (!key && now - this.lastTapTime < 320) {
      this.lastTapTime = 0;
      this.setCameraPreset('photo');
    } else {
      this.lastTapTime = now;
    }

    this.callbacks.onVoxelTap(key, { x: e.clientX, y: e.clientY });
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.controls.dispose();

    this.clearFullGroup();
    this.clearSliceGroup();
    this.disposeFloorGroup();
    this.clearVariantCache();
    this.skyBgTexture?.dispose();
    this.renderer.dispose();
    if (canvas.parentNode === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
