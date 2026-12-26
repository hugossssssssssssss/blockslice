import type {
  AtmosphereMode,
  AtmospherePresetId,
  BuildScenePreset,
  Dimensions,
  GroundStyle,
  ResolvedVoxel,
} from '../types/blueprint';
import type { SliceMode } from '../state/useBuildStore';
import { voxelKey } from '../data/blueprint';

export interface ResolvedAtmosphere {
  presetId: AtmospherePresetId;
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fogColor: string;
  enableHorizonFog: boolean;
  groundStyle: GroundStyle;
  groundColor: string;
  groundEdgeColor: string;
  sunDirection: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fillColor: string;
  fillIntensity: number;
  shadowEnabled: boolean;
  shadowIntensity: number;
  exposure: number;
  emissiveBoost: number;
  glowHaloOpacity: number;
  gridOpacity: number;
  showSkyDome: boolean;
}

export interface EmissiveBlockSpec {
  color: string;
  intensity: number;
  /** Only glow strongly in moody/atmospheric presets (e.g. stained glass / wool glow) */
  moodOnly?: boolean;
  lightColor?: string;
  lightPower?: number;
  lightDistance?: number;
  haloColor?: string;
}

export interface AccentLightCluster {
  x: number;
  y: number;
  z: number;
  color: string;
  power: number;
  distance: number;
  haloColor: string;
  haloScale: number;
}

export type CameraPresetId = 'photo' | 'iso' | 'front' | 'top' | 'reset';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  distance: number;
  maxDistance: number;
}

const BASE_PRESETS: Record<AtmospherePresetId, Omit<ResolvedAtmosphere, 'presetId'>> = {
  gothic: {
    skyTop: '#2e294a',
    skyHorizon: '#564e7a',
    skyBottom: '#26213d',
    fogColor: '#4c456d',
    enableHorizonFog: false,
    groundStyle: 'gothic_mist',
    groundColor: '#4e4760',
    groundEdgeColor: '#373250',
    sunDirection: [-0.52, 0.9, 0.75],
    sunColor: '#efe6ff',
    sunIntensity: 1.75,
    hemiSky: '#b7aee3',
    hemiGround: '#2f2940',
    hemiIntensity: 1.0,
    fillColor: '#a67de6',
    fillIntensity: 0.48,
    shadowEnabled: true,
    shadowIntensity: 0.65,
    exposure: 1.08,
    emissiveBoost: 1.35,
    glowHaloOpacity: 0.52,
    gridOpacity: 0.12,
    showSkyDome: true,
  },
  daylight: {
    skyTop: '#358be0',
    skyHorizon: '#bfe6ff',
    skyBottom: '#78a66e',
    fogColor: '#bfe6ff',
    enableHorizonFog: false,
    groundStyle: 'grass',
    groundColor: '#5b8f3e',
    groundEdgeColor: '#76ab5c',
    sunDirection: [-0.46, 0.96, 0.64],
    sunColor: '#fff9e8',
    sunIntensity: 2.15,
    hemiSky: '#d9eeff',
    hemiGround: '#546b42',
    hemiIntensity: 1.05,
    fillColor: '#9bc4f2',
    fillIntensity: 0.35,
    shadowEnabled: true,
    shadowIntensity: 0.55,
    exposure: 1.06,
    emissiveBoost: 0.65,
    glowHaloOpacity: 0.18,
    gridOpacity: 0.14,
    showSkyDome: true,
  },
  golden: {
    skyTop: '#355387',
    skyHorizon: '#f0a668',
    skyBottom: '#573f3d',
    fogColor: '#df9c6c',
    enableHorizonFog: false,
    groundStyle: 'grass',
    groundColor: '#586e3c',
    groundEdgeColor: '#6f5d48',
    sunDirection: [-0.72, 0.54, 0.58],
    sunColor: '#ffc87d',
    sunIntensity: 2.2,
    hemiSky: '#f7cca6',
    hemiGround: '#3e3338',
    hemiIntensity: 0.88,
    fillColor: '#7a96cc',
    fillIntensity: 0.4,
    shadowEnabled: true,
    shadowIntensity: 0.64,
    exposure: 1.06,
    emissiveBoost: 1.05,
    glowHaloOpacity: 0.38,
    gridOpacity: 0.12,
    showSkyDome: true,
  },
  night: {
    skyTop: '#080e20',
    skyHorizon: '#182546',
    skyBottom: '#0d1221',
    fogColor: '#16213e',
    enableHorizonFog: false,
    groundStyle: 'stone',
    groundColor: '#23293a',
    groundEdgeColor: '#151b2a',
    sunDirection: [-0.4, 0.85, 0.68],
    sunColor: '#a6c4f5',
    sunIntensity: 1.02,
    hemiSky: '#6380bd',
    hemiGround: '#181e2e',
    hemiIntensity: 0.7,
    fillColor: '#856fd1',
    fillIntensity: 0.36,
    shadowEnabled: true,
    shadowIntensity: 0.7,
    exposure: 1.1,
    emissiveBoost: 1.55,
    glowHaloOpacity: 0.68,
    gridOpacity: 0.14,
    showSkyDome: true,
  },
  studio: {
    skyTop: '#484d57',
    skyHorizon: '#636874',
    skyBottom: '#3e424c',
    fogColor: '#5b606c',
    enableHorizonFog: false,
    groundStyle: 'studio',
    groundColor: '#565a64',
    groundEdgeColor: '#484d57',
    sunDirection: [-0.52, 0.92, 0.68],
    sunColor: '#fff6e8',
    sunIntensity: 1.95,
    hemiSky: '#ecf1ff',
    hemiGround: '#3f4552',
    hemiIntensity: 1.0,
    fillColor: '#a8c2e8',
    fillIntensity: 0.42,
    shadowEnabled: true,
    shadowIntensity: 0.58,
    exposure: 1.05,
    emissiveBoost: 0.85,
    glowHaloOpacity: 0.25,
    gridOpacity: 0.12,
    showSkyDome: true,
  },
  clean: {
    skyTop: '#0B0E14',
    skyHorizon: '#0B0E14',
    skyBottom: '#0B0E14',
    fogColor: '#0B0E14',
    enableHorizonFog: false,
    groundStyle: 'none',
    groundColor: '#0B0E14',
    groundEdgeColor: '#0B0E14',
    sunDirection: [-0.5, 0.9, 0.65],
    sunColor: '#fff8ec',
    sunIntensity: 1.45,
    hemiSky: '#f2f6ff',
    hemiGround: '#2d374a',
    hemiIntensity: 1.1,
    fillColor: '#9bbdf2',
    fillIntensity: 0.5,
    shadowEnabled: false,
    shadowIntensity: 0,
    exposure: 1.02,
    emissiveBoost: 0.18,
    glowHaloOpacity: 0,
    gridOpacity: 1,
    showSkyDome: false,
  },
};

export function resolveAtmosphere(
  mode: AtmosphereMode,
  scenePreset: BuildScenePreset | undefined,
  sliceMode: SliceMode,
): ResolvedAtmosphere {
  const requestedId = mode === 'photo' ? scenePreset?.atmosphere : mode;
  const effectiveId: AtmospherePresetId =
    requestedId && Object.prototype.hasOwnProperty.call(BASE_PRESETS, requestedId)
      ? requestedId
      : 'daylight';
  const base = BASE_PRESETS[effectiveId];

  const applyBuildOverrides = mode === 'photo' && scenePreset && effectiveId !== 'clean';
  const resolved: ResolvedAtmosphere = {
    presetId: effectiveId,
    ...base,
    ...(applyBuildOverrides
      ? {
          skyTop: scenePreset.skyTop ?? base.skyTop,
          skyHorizon: scenePreset.skyHorizon ?? base.skyHorizon,
          skyBottom: scenePreset.skyBottom ?? base.skyBottom,
          fogColor: scenePreset.fogColor ?? base.fogColor,
          groundStyle: scenePreset.groundStyle ?? base.groundStyle,
          groundColor: scenePreset.groundColor ?? base.groundColor,
          groundEdgeColor: scenePreset.groundEdgeColor ?? base.groundEdgeColor,
          sunDirection: scenePreset.sunDirection ?? base.sunDirection,
          sunColor: scenePreset.sunColor ?? base.sunColor,
          sunIntensity: scenePreset.sunIntensity ?? base.sunIntensity,
          hemiSky: scenePreset.ambientSky ?? base.hemiSky,
          hemiGround: scenePreset.ambientGround ?? base.hemiGround,
          hemiIntensity: scenePreset.ambientIntensity ?? base.hemiIntensity,
        }
      : {}),
  };

  if (sliceMode !== 'full' && resolved.presetId !== 'clean') {
    resolved.shadowIntensity = Math.min(resolved.shadowIntensity, 0.28);
    resolved.hemiIntensity = Math.max(resolved.hemiIntensity, 1.12);
    resolved.glowHaloOpacity = Math.min(resolved.glowHaloOpacity, 0.15);
    resolved.gridOpacity = Math.max(resolved.gridOpacity, 0.52);
  }

  return resolved;
}

/**
 * Linear horizon-only fog bounds: starts FAR behind the build so voxels stay 100% crisp
 * with zero haze/cloudiness, while only dissolving the far edge of the ground disc into sky.
 */
export function computeHorizonFog(
  dimensions: Dimensions,
  cameraDistance: number,
): { near: number; far: number } {
  const maxDim = Math.max(dimensions.x, dimensions.y, dimensions.z, 12);
  const near = Math.max(maxDim * 2.8, cameraDistance * 1.65);
  const far = Math.max(near + 120, near * 2.25);
  return { near: Math.round(near), far: Math.round(far) };
}

const EMISSIVE_BLOCKS: Record<string, EmissiveBlockSpec> = {
  'minecraft:lantern': {
    color: '#ffb444',
    intensity: 1.5,
    lightColor: '#ffaa3b',
    lightPower: 145,
    lightDistance: 15,
    haloColor: '#ffc86e',
  },
  'minecraft:soul_lantern': {
    color: '#4de8f5',
    intensity: 1.45,
    lightColor: '#48e0f0',
    lightPower: 125,
    lightDistance: 14,
    haloColor: '#75f4ff',
  },
  'minecraft:torch': {
    color: '#ffae33',
    intensity: 1.4,
    lightColor: '#ffaa33',
    lightPower: 105,
    lightDistance: 12,
    haloColor: '#ffc86e',
  },
  'minecraft:soul_torch': {
    color: '#4be6f5',
    intensity: 1.35,
    lightColor: '#48e0f0',
    lightPower: 95,
    lightDistance: 11,
    haloColor: '#75f4ff',
  },
  'minecraft:campfire': {
    color: '#ff7a1f',
    intensity: 1.45,
    lightColor: '#ff8833',
    lightPower: 165,
    lightDistance: 16,
    haloColor: '#ffa654',
  },
  'minecraft:soul_campfire': {
    color: '#3fe0f0',
    intensity: 1.45,
    lightColor: '#3fe0f0',
    lightPower: 155,
    lightDistance: 15,
    haloColor: '#75f4ff',
  },
  'minecraft:glowstone': {
    color: '#ffcf6e',
    intensity: 1.4,
    lightColor: '#ffcf6e',
    lightPower: 170,
    lightDistance: 16,
    haloColor: '#ffe099',
  },
  'minecraft:shroomlight': {
    color: '#ffb052',
    intensity: 1.4,
    lightColor: '#ffad4d',
    lightPower: 170,
    lightDistance: 16,
    haloColor: '#ffc980',
  },
  'minecraft:sea_lantern': {
    color: '#a8f2ea',
    intensity: 1.4,
    lightColor: '#98ebe2',
    lightPower: 165,
    lightDistance: 16,
    haloColor: '#bdf7f1',
  },
  'minecraft:ochre_froglight': {
    color: '#ffe599',
    intensity: 1.4,
    lightColor: '#ffe085',
    lightPower: 165,
    lightDistance: 16,
    haloColor: '#fff0bd',
  },
  'minecraft:pearlescent_froglight': {
    color: '#f2b8f5',
    intensity: 1.4,
    lightColor: '#e89bf0',
    lightPower: 165,
    lightDistance: 16,
    haloColor: '#f7c7fa',
  },
  'minecraft:verdant_froglight': {
    color: '#a8f5b8',
    intensity: 1.4,
    lightColor: '#96ebaa',
    lightPower: 165,
    lightDistance: 16,
    haloColor: '#c2fad0',
  },
  'minecraft:end_rod': {
    color: '#fff4e0',
    intensity: 1.3,
    lightColor: '#fff2d6',
    lightPower: 95,
    lightDistance: 11,
    haloColor: '#fff6e5',
  },
  'minecraft:crying_obsidian': {
    color: '#a838f0',
    intensity: 0.9,
    moodOnly: true,
  },
  'minecraft:magenta_glazed_terracotta': {
    color: '#e84ee0',
    intensity: 1.2,
    moodOnly: true,
    lightColor: '#e040fb',
    lightPower: 165,
    lightDistance: 15,
    haloColor: '#e879f9',
  },
  'minecraft:pink_stained_glass': {
    color: '#f472c8',
    intensity: 1.1,
    moodOnly: true,
    lightColor: '#e879f9',
    lightPower: 120,
    lightDistance: 13,
    haloColor: '#f0abfc',
  },
  'minecraft:pink_stained_glass_pane': {
    color: '#f472c8',
    intensity: 1.1,
    moodOnly: true,
  },
  'minecraft:magenta_stained_glass': {
    color: '#d946ef',
    intensity: 1.05,
    moodOnly: true,
    lightColor: '#d946ef',
    lightPower: 130,
    lightDistance: 14,
    haloColor: '#e879f9',
  },
  'minecraft:magenta_stained_glass_pane': {
    color: '#d946ef',
    intensity: 1.15,
    moodOnly: true,
    haloColor: '#e879f9',
  },
  'minecraft:purple_stained_glass': {
    color: '#9c42f5',
    intensity: 0.9,
    moodOnly: true,
  },
  'minecraft:purple_stained_glass_pane': {
    color: '#a84cf7',
    intensity: 1.0,
    moodOnly: true,
  },
  'minecraft:magenta_wool': {
    color: '#cf42cc',
    intensity: 0.55,
    moodOnly: true,
  },
  'minecraft:purple_wool': {
    color: '#7c2ec4',
    intensity: 0.36,
    moodOnly: true,
  },
};

export function getBlockEmissiveSpec(blockId: string): EmissiveBlockSpec | null {
  return EMISSIVE_BLOCKS[blockId] ?? null;
}

export function computeEffectiveEmissiveIntensity(
  blockId: string,
  emissiveBoost: number,
): number {
  const spec = EMISSIVE_BLOCKS[blockId];
  if (!spec || emissiveBoost <= 0.01) return 0;
  if (spec.moodOnly) {
    if (emissiveBoost < 0.95) return 0;
    return Number((spec.intensity * ((emissiveBoost - 0.5) / 0.75)).toFixed(3));
  }
  return Number((spec.intensity * Math.max(0.35, emissiveBoost)).toFixed(3));
}

export function extractAccentLights(
  voxels: Map<string, ResolvedVoxel>,
  dimensions: Dimensions,
  emissiveBoost: number,
  maxLights = 6,
): AccentLightCluster[] {
  if (emissiveBoost <= 0.25 || maxLights <= 0) return [];

  const cellSize = 7;
  const offsetX = dimensions.x / 2 - 0.5;
  const offsetZ = dimensions.z / 2 - 0.5;

  interface Bucket {
    sumX: number;
    sumY: number;
    sumZ: number;
    count: number;
    color: string;
    haloColor: string;
    power: number;
    distance: number;
    priority: number;
  }

  const buckets = new Map<string, Bucket>();
  const dirs: ReadonlyArray<[number, number, number]> = [
    [0, 0, 1],
    [-1, 0, 0],
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ];

  for (const v of voxels.values()) {
    const spec = EMISSIVE_BLOCKS[v.blockId];
    if (!spec || !spec.lightColor || !spec.lightPower) continue;
    if (spec.moodOnly && emissiveBoost < 0.95) continue;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (const [dx, dy, dz] of dirs) {
      if (!voxels.has(voxelKey(v.x + dx, v.y + dy, v.z + dz))) {
        nx += dx;
        ny += dy;
        nz += dz;
      }
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    const wx = v.x - offsetX + (nx / len) * 1.1;
    const wy = v.y + 0.5 + (ny / len) * 0.4;
    const wz = v.z - offsetZ + (nz / len) * 1.1;

    const ck = `${Math.floor(v.x / cellSize)},${Math.floor(v.y / cellSize)},${Math.floor(v.z / cellSize)}:${spec.lightColor}`;
    const existing = buckets.get(ck);
    const weight = spec.moodOnly ? 1.1 : 1.4;
    if (existing) {
      existing.sumX += wx;
      existing.sumY += wy;
      existing.sumZ += wz;
      existing.count += 1;
      existing.priority += weight;
    } else {
      buckets.set(ck, {
        sumX: wx,
        sumY: wy,
        sumZ: wz,
        count: 1,
        color: spec.lightColor,
        haloColor: spec.haloColor ?? spec.lightColor,
        power: spec.lightPower,
        distance: spec.lightDistance ?? 14,
        priority: weight,
      });
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, maxLights)
    .map((b) => ({
      x: Number((b.sumX / b.count).toFixed(2)),
      y: Number((b.sumY / b.count).toFixed(2)),
      z: Number((b.sumZ / b.count).toFixed(2)),
      color: b.color,
      haloColor: b.haloColor,
      haloScale: Number((3.4 + Math.min(4.2, Math.log2(b.count + 1) * 1.6)).toFixed(2)),
      power: Math.round(b.power * Math.min(1.6, 0.85 + Math.log2(b.count + 1) * 0.35) * emissiveBoost),
      distance: b.distance + Math.min(6, b.count),
    }));
}

export function computeCameraPose(
  preset: CameraPresetId,
  dimensions: Dimensions,
  scenePreset?: BuildScenePreset,
  fovDeg = 34,
): CameraPose {
  const maxDim = Math.max(dimensions.x, dimensions.y, dimensions.z, 8);
  const maxDistance = Math.max(180, maxDim * 3.8);
  const targetY = Math.max(1.5, dimensions.y * 0.45);
  const halfTan = Math.tan(((fovDeg * Math.PI) / 180) * 0.5);

  const horizSpan = Math.hypot(dimensions.x, dimensions.z);
  const fitSpan = Math.max(dimensions.y * 1.06, horizSpan * 0.72);
  const baseDist = (fitSpan / (2 * halfTan)) * 1.24;

  const usePhotoAngle =
    preset === 'photo' || (preset === 'reset' && scenePreset?.cameraYawDeg !== undefined);

  if (usePhotoAngle) {
    const yawDeg = scenePreset?.cameraYawDeg ?? 28;
    const pitchDeg = scenePreset?.cameraPitchDeg ?? 14;
    const yaw = (yawDeg * Math.PI) / 180;
    const pitch = (pitchDeg * Math.PI) / 180;
    return {
      position: [
        Math.sin(yaw) * Math.cos(pitch) * baseDist,
        targetY + Math.sin(pitch) * baseDist,
        Math.cos(yaw) * Math.cos(pitch) * baseDist,
      ],
      target: [0, targetY, 0],
      distance: baseDist,
      maxDistance,
    };
  }

  if (preset === 'front') {
    const d = baseDist * 1.02;
    return {
      position: [0, targetY + d * 0.14, d],
      target: [0, targetY, 0],
      distance: d,
      maxDistance,
    };
  }

  if (preset === 'top') {
    const d = baseDist * 1.28;
    return {
      position: [0, targetY + d, 0.01],
      target: [0, targetY, 0],
      distance: d,
      maxDistance,
    };
  }

  const d = baseDist * 1.05;
  const yaw = (38 * Math.PI) / 180;
  const pitch = (28 * Math.PI) / 180;
  return {
    position: [
      Math.sin(yaw) * Math.cos(pitch) * d,
      targetY + Math.sin(pitch) * d,
      Math.cos(yaw) * Math.cos(pitch) * d,
    ],
    target: [0, targetY, 0],
    distance: d,
    maxDistance,
  };
}
