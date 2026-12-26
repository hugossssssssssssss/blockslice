import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getVoxelsForLayer } from '../data/blueprint';
import { getSharedTextureLibrary, type TextureLibrary } from './textures';
import {
  buildLayerGroup,
  getLayerVisibilityMode,
  resolveLayersToRebuild,
} from './shapes3d';
import {
  computeCameraPose,
  extractAccentLights,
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

export interface Scene3DCallbacks {
  onVoxelTap: (key: string | null, clientPos: { x: number; y: number }) => void;
}

const CAMERA_FOV = 34;

export class Scene3DController {
  private container: HTMLElement;
  private callbacks: Scene3DCallbacks;
  private textures: TextureLibrary;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private useBloom = false;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private accentLightGroup: THREE.Group;

  private skyDome: THREE.Mesh;
  private skyUniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uBottomColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunGlowColor: { value: THREE.Color };
  };

  private buildRoot: THREE.Group;
  private floorGroup: THREE.Group;
  private layerGroups = new Map<number, THREE.Group>();
  private variantCache = new Map<string, THREE.MeshLambertMaterial[]>();
  private cachedVoxels = new Map<string, ResolvedVoxel>();

  private dimensions: Dimensions = { x: 11, y: 10, z: 11 };
  private scenePreset: BuildScenePreset | undefined = undefined;
  private atmosphereMode: AtmosphereMode = 'photo';
  private resolvedAtmo: ResolvedAtmosphere;
  private currentY = 0;
  private sliceMode: SliceMode = 'accumulated';
  private highlightedBlockId: string | null = null;

  private shadowNeedsUpdate = true;
  private lastGroundKey = '';
  private rafId = 0;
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
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, w / h, 0.1, 800);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Optional HDR Bloom composer (used cleanly in gothic/night/golden/studio presets)
    try {
      const samples = this.renderer.capabilities.isWebGL2
        ? Math.min(4, this.renderer.capabilities.maxSamples || 0)
        : 0;
      const rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples,
      });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.5, 0.96);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } catch {
      this.composer = null;
      this.bloomPass = null;
    }

    // Smooth atmospheric gradient sky dome (zero external textures, 100% offline PWA)
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#35314f') },
      uHorizonColor: { value: new THREE.Color('#595377') },
      uBottomColor: { value: new THREE.Color('#2d2942') },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.85, 0.65).normalize() },
      uSunGlowColor: { value: new THREE.Color('#e9defa') },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunGlowColor;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 col = h >= 0.0
            ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.58))
            : mix(uHorizonColor, uBottomColor, pow(clamp(-h, 0.0, 1.0), 0.45));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunGlowColor * pow(sunDot, 14.0) * 0.22;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 16), skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Three-point architectural lighting rig + static shadow map
    this.hemiLight = new THREE.HemisphereLight('#f2f6ff', '#242d3f', 1.0);
    this.hemiLight.position.set(0, 80, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff6e6', 1.75);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.normalBias = 0.045;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.radius = 2.2;
    this.scene.add(this.keyLight.target);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#9bbdf2', 0.45);
    this.fillLight.position.set(28, 16, -24);
    this.scene.add(this.fillLight);

    this.accentLightGroup = new THREE.Group();
    this.floorGroup = new THREE.Group();
    this.buildRoot = new THREE.Group();
    this.scene.add(this.accentLightGroup);
    this.scene.add(this.floorGroup);
    this.scene.add(this.buildRoot);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 300;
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

    this.applyAtmosphere(true);
    this.setCameraPreset('photo');
    this.animate();
  }

  private clearVariantCache(): void {
    const disposed = new Set<THREE.Material>();
    for (const set of this.variantCache.values()) {
      for (const m of set) {
        if (!disposed.has(m)) {
          disposed.add(m);
          m.dispose();
        }
      }
    }
    this.variantCache.clear();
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

  private makeGroundTexture(style: GroundStyle, centerHex: string, edgeHex: string): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const cx = size / 2;
      const grad = ctx.createRadialGradient(cx, cx, size * 0.04, cx, cx, size * 0.5);
      if (style === 'gothic_mist') {
        grad.addColorStop(0, '#96879c'); // Subtle dusty frost/stone clearing right around gothic manor base
        grad.addColorStop(0.18, '#6a5d73');
        grad.addColorStop(0.45, centerHex);
        grad.addColorStop(0.82, edgeHex);
        grad.addColorStop(1, edgeHex);
      } else if (style === 'grass') {
        grad.addColorStop(0, centerHex);
        grad.addColorStop(0.6, edgeHex);
        grad.addColorStop(1, edgeHex);
      } else {
        grad.addColorStop(0, centerHex);
        grad.addColorStop(0.75, edgeHex);
        grad.addColorStop(1, edgeHex);
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Subtle organic pixel grain matching Minecraft voxel aesthetic
      const dots = style === 'studio' ? 400 : 1800;
      let seed = 1337;
      const next = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < dots; i++) {
        const px = Math.floor(next() * size);
        const py = Math.floor(next() * size);
        const alpha = style === 'studio' ? 0.035 : 0.075;
        ctx.fillStyle = next() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
        ctx.fillRect(px, py, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private makeContactShadowTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
      grad.addColorStop(0, 'rgba(6, 6, 14, 0.52)');
      grad.addColorStop(0.55, 'rgba(6, 6, 14, 0.28)');
      grad.addColorStop(1, 'rgba(6, 6, 14, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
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

    // 1. Atmospheric terrain / shadow-receiving plinth disc
    if (atmo.groundStyle !== 'none') {
      const discRadius = Math.max(135, maxFootprint * 3.4);
      const tex = this.makeGroundTexture(atmo.groundStyle, atmo.groundColor, atmo.groundEdgeColor);
      const discMat = new THREE.MeshLambertMaterial({ map: tex });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(discRadius, 56), discMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = -0.025;
      disc.receiveShadow = true;
      this.floorGroup.add(disc);

      // Soft contact shadow directly beneath footprint so base feels anchored
      const shadowW = this.dimensions.x * 1.48;
      const shadowD = this.dimensions.z * 1.48;
      const contactTex = this.makeContactShadowTexture();
      const contactMat = new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
      });
      const contact = new THREE.Mesh(new THREE.PlaneGeometry(shadowW, shadowD), contactMat);
      contact.rotation.x = -Math.PI / 2;
      contact.position.y = -0.008;
      this.floorGroup.add(contact);
    }

    // 2. Crisp voxel alignment grid (subtle in showcase mode, bright in Clean / layer-slicing modes)
    const gridSize = maxFootprint + 4;
    const grid = new THREE.GridHelper(
      gridSize,
      gridSize,
      atmo.presetId === 'clean' ? '#334155' : '#94a3b8',
      atmo.presetId === 'clean' ? '#1b2434' : '#64748b',
    );
    grid.position.set(0, 0.006, 0);
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const gm of gridMats) {
      gm.transparent = atmo.gridOpacity < 0.99;
      gm.opacity = atmo.gridOpacity;
      gm.depthWrite = false;
    }
    this.floorGroup.add(grid);

    // 3. Cardinal compass badges
    const halfX = this.dimensions.x / 2 + 1.6;
    const halfZ = this.dimensions.z / 2 + 1.6;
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

  private updateShadowFrustum(): void {
    const span = Math.max(this.dimensions.x, this.dimensions.y, this.dimensions.z, 12);
    const dir = new THREE.Vector3(...this.resolvedAtmo.sunDirection).normalize();
    const targetY = Math.max(1.5, this.dimensions.y * 0.42);
    const lightDist = span * 1.9 + 20;

    this.keyLight.target.position.set(0, targetY, 0);
    this.keyLight.position.set(
      dir.x * lightDist,
      targetY + Math.max(0.25, dir.y) * lightDist,
      dir.z * lightDist,
    );

    const r = span * 0.85 + 8;
    const cam = this.keyLight.shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 2;
    cam.far = lightDist * 2.5 + span;
    cam.updateProjectionMatrix();
    this.shadowNeedsUpdate = true;
  }

  private rebuildAccentLights(): void {
    while (this.accentLightGroup.children.length > 0) {
      const child = this.accentLightGroup.children[0];
      this.accentLightGroup.remove(child);
    }

    const clusters = extractAccentLights(
      this.cachedVoxels,
      this.dimensions,
      this.resolvedAtmo.emissiveBoost,
      6,
    );
    for (const c of clusters) {
      const pt = new THREE.PointLight(c.color, c.power, c.distance, 1.9);
      pt.position.set(c.x, c.y, c.z);
      pt.castShadow = false;
      this.accentLightGroup.add(pt);
    }
  }

  private applyAtmosphere(forceRebuildLights = false): void {
    const prevBoost = this.resolvedAtmo.emissiveBoost;
    const atmo = resolveAtmosphere(this.atmosphereMode, this.scenePreset, this.sliceMode);
    this.resolvedAtmo = atmo;

    // Sky dome + background + atmospheric fog
    this.scene.background = new THREE.Color(atmo.fogColor);
    this.skyDome.visible = atmo.showSkyDome;
    this.skyUniforms.uTopColor.value.set(atmo.skyTop);
    this.skyUniforms.uHorizonColor.value.set(atmo.skyHorizon);
    this.skyUniforms.uBottomColor.value.set(atmo.skyBottom);
    this.skyUniforms.uSunDir.value.set(...atmo.sunDirection).normalize();
    this.skyUniforms.uSunGlowColor.value.set(atmo.sunColor);

    if (atmo.fogDensity > 0) {
      this.scene.fog = new THREE.FogExp2(atmo.fogColor, atmo.fogDensity);
    } else {
      this.scene.fog = null;
    }

    // Directional key, hemisphere sky/ground, and cool/magical fill light
    this.hemiLight.color.set(atmo.hemiSky);
    this.hemiLight.groundColor.set(atmo.hemiGround);
    this.hemiLight.intensity = atmo.hemiIntensity;

    this.keyLight.color.set(atmo.sunColor);
    this.keyLight.intensity = atmo.sunIntensity;
    this.keyLight.castShadow = atmo.shadowEnabled;
    this.keyLight.shadow.intensity = atmo.shadowIntensity;
    this.renderer.shadowMap.enabled = atmo.shadowEnabled;
    this.updateShadowFrustum();

    this.fillLight.color.set(atmo.fillColor);
    this.fillLight.intensity = atmo.fillIntensity;

    // Tone mapping & selective HDR bloom
    this.renderer.toneMappingExposure = atmo.exposure;
    this.useBloom = Boolean(this.composer && this.bloomPass && atmo.bloomStrength > 0.01);
    if (this.bloomPass && this.useBloom) {
      this.bloomPass.strength = atmo.bloomStrength;
      this.bloomPass.radius = atmo.bloomRadius;
      this.bloomPass.threshold = atmo.bloomThreshold;
    }

    // Update emissive glow on block materials + accent point lights
    const boostChanged = Math.abs(prevBoost - atmo.emissiveBoost) >= 0.01;
    if (boostChanged || forceRebuildLights) {
      this.textures.updateEmissiveBoost(atmo.emissiveBoost);
      if (boostChanged) {
        this.clearVariantCache();
      }
      this.rebuildAccentLights();
    }

    this.rebuildFloor();
    this.shadowNeedsUpdate = true;
  }

  setScenePreset(preset: BuildScenePreset | undefined): void {
    this.scenePreset = preset;
    this.applyAtmosphere(true);
  }

  setAtmosphereMode(mode: AtmosphereMode): void {
    this.atmosphereMode = mode;
    this.applyAtmosphere(true);
    this.applySliceAndHighlight();
  }

  setDimensions(dims: Dimensions, scenePreset?: BuildScenePreset): void {
    this.dimensions = dims;
    if (scenePreset !== undefined) {
      this.scenePreset = scenePreset;
    }
    this.applyAtmosphere(true);
    this.setCameraPreset('photo');
  }

  private disposeLayerGroup(group: THREE.Group): void {
    group.traverse((child) => {
      if ((child as THREE.InstancedMesh).isInstancedMesh) {
        (child as THREE.InstancedMesh).dispose();
      }
    });
  }

  syncVoxels(voxels: Map<string, ResolvedVoxel>, dirtyLayers: number[] | 'all' = 'all'): void {
    this.cachedVoxels = voxels;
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

    this.rebuildAccentLights();
    this.applySliceAndHighlight();
    this.shadowNeedsUpdate = true;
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
    if (sliceModeChanged) {
      this.applyAtmosphere(false);
    }
    this.applySliceAndHighlight();
    this.shadowNeedsUpdate = true;
  }

  private applySliceAndHighlight(): void {
    for (const [y, group] of this.layerGroups.entries()) {
      const mode = getLayerVisibilityMode(y, this.currentY, this.sliceMode);
      group.visible = mode !== 'hidden';
      if (!group.visible) continue;

      const isActiveLayer = mode === 'active';
      const hasHighlight = this.highlightedBlockId !== null;
      const allowCast = mode !== 'ghost';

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

        mesh.castShadow = allowCast && Boolean(mesh.userData.castsShadowBase);
        const mats = this.getVariantMaterials(blockId, variant);
        mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
      });
    }
  }

  setCameraPreset(preset: CameraPresetId): void {
    const pose = computeCameraPose(preset, this.dimensions, this.scenePreset, CAMERA_FOV);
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
    this.composer?.setSize(w, h);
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

    if (this.shadowNeedsUpdate && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowNeedsUpdate = false;
    }

    if (this.useBloom && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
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

    this.disposeFloorGroup();
    this.clearVariantCache();

    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
