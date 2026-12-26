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
  fogDensity: number;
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
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  emissiveBoost: number;
  gridOpacity: number;
  showSkyDome: boolean;
}

export interface EmissiveBlockSpec {
  color: string;
  intensity: number;
  /** Only glow strongly in moody/atmospheric presets (e.g. stained glass / wool glow) */
  moodOnly?: boolean;
  /** Casts a soft local point light when clustered */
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
}

export type CameraPresetId = 'photo' | 'iso' | 'front' | 'top' | 'reset';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  maxDistance: number;
}

const BASE_PRESETS: Record<AtmospherePresetId, Omit<ResolvedAtmosphere, 'presetId'>> = {
  gothic: {
    skyTop: '#35314f',
    skyHorizon: '#595377',
    skyBottom: '#2d2942',
    fogColor: '#4c4769',
    fogDensity: 0.0042,
    groundStyle: 'gothic_mist',
    groundColor: '#524b5d',
    groundEdgeColor: '#3a3552',
    sunDirection: [-0.55, 0.92, 0.72],
    sunColor: '#e9defa',
    sunIntensity: 1.55,
    hemiSky: '#a89fd4',
    hemiGround: '#2f293c',
    hemiIntensity: 0.92,
    fillColor: '#9c78d8',
    fillIntensity: 0.45,
    shadowEnabled: true,
    shadowIntensity: 0.68,
    exposure: 1.06,
    bloomStrength: 0.42,
    bloomRadius: 0.55,
    bloomThreshold: 0.96,
    emissiveBoost: 1.25,
    gridOpacity: 0.14,
    showSkyDome: true,
  },
  daylight: {
    skyTop: '#4e96db',
    skyHorizon: '#b9def7',
    skyBottom: '#7ea47a',
    fogColor: '#b5d6ef',
    fogDensity: 0.0028,
    groundStyle: 'grass',
    groundColor: '#5c8c42',
    groundEdgeColor: '#6f9c58',
    sunDirection: [-0.48, 0.95, 0.62],
    sunColor: '#fff6df',
    sunIntensity: 2.05,
    hemiSky: '#c7e3ff',
    hemiGround: '#4a5a3a',
    hemiIntensity: 0.95,
    fillColor: '#9bc4f2',
    fillIntensity: 0.36,
    shadowEnabled: true,
    shadowIntensity: 0.58,
    exposure: 1.04,
    bloomStrength: 0.16,
    bloomRadius: 0.4,
    bloomThreshold: 1.18,
    emissiveBoost: 0.7,
    gridOpacity: 0.16,
    showSkyDome: true,
  },
  golden: {
    skyTop: '#3e5c8c',
    skyHorizon: '#e8a26a',
    skyBottom: '#5a4341',
    fogColor: '#c98e6b',
    fogDensity: 0.0036,
    groundStyle: 'grass',
    groundColor: '#586d3c',
    groundEdgeColor: '#6b5c49',
    sunDirection: [-0.72, 0.52, 0.58],
    sunColor: '#ffc57a',
    sunIntensity: 2.15,
    hemiSky: '#f5c79e',
    hemiGround: '#3d3338',
    hemiIntensity: 0.82,
    fillColor: '#7a96cc',
    fillIntensity: 0.4,
    shadowEnabled: true,
    shadowIntensity: 0.66,
    exposure: 1.05,
    bloomStrength: 0.32,
    bloomRadius: 0.5,
    bloomThreshold: 0.94,
    emissiveBoost: 1.05,
    gridOpacity: 0.14,
    showSkyDome: true,
  },
  night: {
    skyTop: '#0d1428',
    skyHorizon: '#1f2b4d',
    skyBottom: '#111626',
    fogColor: '#19233f',
    fogDensity: 0.0046,
    groundStyle: 'stone',
    groundColor: '#252b3b',
    groundEdgeColor: '#181e2d',
    sunDirection: [-0.4, 0.85, 0.68],
    sunColor: '#9fbcf0',
    sunIntensity: 0.92,
    hemiSky: '#5874ad',
    hemiGround: '#161b29',
    hemiIntensity: 0.62,
    fillColor: '#7e6bc4',
    fillIntensity: 0.32,
    shadowEnabled: true,
    shadowIntensity: 0.72,
    exposure: 1.08,
    bloomStrength: 0.55,
    bloomRadius: 0.62,
    bloomThreshold: 0.82,
    emissiveBoost: 1.45,
    gridOpacity: 0.16,
    showSkyDome: true,
  },
  studio: {
    skyTop: '#4a4e57',
    skyHorizon: '#636873',
    skyBottom: '#41454e',
    fogColor: '#5b606b',
    fogDensity: 0.0032,
    groundStyle: 'studio',
    groundColor: '#575b65',
    groundEdgeColor: '#4a4e57',
    sunDirection: [-0.52, 0.92, 0.68],
    sunColor: '#fff5e4',
    sunIntensity: 1.85,
    hemiSky: '#e8eefc',
    hemiGround: '#3d424e',
    hemiIntensity: 0.96,
    fillColor: '#a8c2e8',
    fillIntensity: 0.42,
    shadowEnabled: true,
    shadowIntensity: 0.6,
    exposure: 1.04,
    bloomStrength: 0.22,
    bloomRadius: 0.45,
    bloomThreshold: 1.15,
    emissiveBoost: 0.85,
    gridOpacity: 0.14,
    showSkyDome: true,
  },
  clean: {
    skyTop: '#0B0E14',
    skyHorizon: '#0B0E14',
    skyBottom: '#0B0E14',
    fogColor: '#0B0E14',
    fogDensity: 0,
    groundStyle: 'none',
    groundColor: '#0B0E14',
    groundEdgeColor: '#0B0E14',
    sunDirection: [-0.5, 0.9, 0.65],
    sunColor: '#fff7ea',
    sunIntensity: 1.4,
    hemiSky: '#f2f6ff',
    hemiGround: '#2a3346',
    hemiIntensity: 1.05,
    fillColor: '#9bbdf2',
    fillIntensity: 0.5,
    shadowEnabled: false,
    shadowIntensity: 0,
    exposure: 1.0,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1.5,
    emissiveBoost: 0.2,
    gridOpacity: 1,
    showSkyDome: false,
  },
};

export function resolveAtmosphere(
  mode: AtmosphereMode,
  scenePreset: BuildScenePreset | undefined,
  sliceMode: SliceMode,
): ResolvedAtmosphere {
  const effectiveId: AtmospherePresetId =
    mode === 'photo' ? scenePreset?.atmosphere ?? 'daylight' : mode;
  const base = BASE_PRESETS[effectiveId];

  // Apply per-build photo color overrides only when viewing in 'photo' mode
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
          fogDensity: scenePreset.fogDensity ?? base.fogDensity,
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

  // When slicing layer-by-layer, soften shadows and lift readability so builders see every block clearly
  if (sliceMode !== 'full' && resolved.presetId !== 'clean') {
    resolved.shadowIntensity = Math.min(resolved.shadowIntensity, 0.3);
    resolved.hemiIntensity = Math.max(resolved.hemiIntensity, 1.05);
    resolved.bloomStrength = Math.min(resolved.bloomStrength, 0.18);
    resolved.gridOpacity = Math.max(resolved.gridOpacity, 0.55);
  }

  return resolved;
}

const EMISSIVE_BLOCKS: Record<string, EmissiveBlockSpec> = {
  'minecraft:lantern': {
    color: '#ffb444',
    intensity: 1.55,
    lightColor: '#ffaa3b',
    lightPower: 140,
    lightDistance: 14,
    haloColor: '#ffc266',
  },
  'minecraft:soul_lantern': {
    color: '#4de8f5',
    intensity: 1.5,
    lightColor: '#48e0f0',
    lightPower: 120,
    lightDistance: 13,
    haloColor: '#72f3ff',
  },
  'minecraft:torch': {
    color: '#ffae33',
    intensity: 1.45,
    lightColor: '#ffaa33',
    lightPower: 100,
    lightDistance: 12,
    haloColor: '#ffc466',
  },
  'minecraft:soul_torch': {
    color: '#4be6f5',
    intensity: 1.4,
    lightColor: '#48e0f0',
    lightPower: 95,
    lightDistance: 11,
  },
  'minecraft:campfire': {
    color: '#ff7a1f',
    intensity: 1.5,
    lightColor: '#ff8833',
    lightPower: 160,
    lightDistance: 15,
    haloColor: '#ff9d4d',
  },
  'minecraft:soul_campfire': {
    color: '#3fe0f0',
    intensity: 1.5,
    lightColor: '#3fe0f0',
    lightPower: 150,
    lightDistance: 15,
  },
  'minecraft:glowstone': {
    color: '#ffcf6e',
    intensity: 1.45,
    lightColor: '#ffcf6e',
    lightPower: 170,
    lightDistance: 16,
  },
  'minecraft:shroomlight': {
    color: '#ffb052',
    intensity: 1.45,
    lightColor: '#ffad4d',
    lightPower: 170,
    lightDistance: 16,
  },
  'minecraft:sea_lantern': {
    color: '#a8f2ea',
    intensity: 1.45,
    lightColor: '#98ebe2',
    lightPower: 165,
    lightDistance: 16,
  },
  'minecraft:ochre_froglight': {
    color: '#ffe599',
    intensity: 1.45,
    lightColor: '#ffe085',
    lightPower: 165,
    lightDistance: 16,
  },
  'minecraft:pearlescent_froglight': {
    color: '#f2b8f5',
    intensity: 1.45,
    lightColor: '#e89bf0',
    lightPower: 165,
    lightDistance: 16,
  },
  'minecraft:verdant_froglight': {
    color: '#a8f5b8',
    intensity: 1.45,
    lightColor: '#96ebaa',
    lightPower: 165,
    lightDistance: 16,
  },
  'minecraft:end_rod': {
    color: '#fff4e0',
    intensity: 1.35,
    lightColor: '#fff2d6',
    lightPower: 95,
    lightDistance: 11,
  },
  'minecraft:crying_obsidian': {
    color: '#a838f0',
    intensity: 0.9,
    moodOnly: true,
  },
  'minecraft:magenta_glazed_terracotta': {
    color: '#e84ee0',
    intensity: 1.15,
    moodOnly: true,
    lightColor: '#e040fb',
    lightPower: 155,
    lightDistance: 14,
  },
  'minecraft:pink_stained_glass': {
    color: '#f472c8',
    intensity: 1.05,
    moodOnly: true,
    lightColor: '#e879f9',
    lightPower: 115,
    lightDistance: 12,
  },
  'minecraft:pink_stained_glass_pane': {
    color: '#f472c8',
    intensity: 1.05,
    moodOnly: true,
  },
  'minecraft:magenta_stained_glass': {
    color: '#d946ef',
    intensity: 1.0,
    moodOnly: true,
    lightColor: '#d946ef',
    lightPower: 125,
    lightDistance: 13,
  },
  'minecraft:magenta_stained_glass_pane': {
    color: '#d946ef',
    intensity: 1.1,
    moodOnly: true,
  },
  'minecraft:purple_stained_glass': {
    color: '#9c42f5',
    intensity: 0.85,
    moodOnly: true,
  },
  'minecraft:purple_stained_glass_pane': {
    color: '#a84cf7',
    intensity: 0.95,
    moodOnly: true,
  },
  'minecraft:magenta_wool': {
    color: '#cf42cc',
    intensity: 0.52,
    moodOnly: true,
  },
  'minecraft:purple_wool': {
    color: '#7c2ec4',
    intensity: 0.34,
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
    // Only glow noticeably in rich atmospheric presets (gothic/night/golden), keep neutral in daylight/clean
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

    // Nudge light slightly toward adjacent open air so it illuminates facade walls instead of inside masonry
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
      maxDistance,
    };
  }

  if (preset === 'front') {
    return {
      position: [0, targetY + baseDist * 0.14, baseDist * 1.02],
      target: [0, targetY, 0],
      maxDistance,
    };
  }

  if (preset === 'top') {
    return {
      position: [0, targetY + baseDist * 1.28, 0.01],
      target: [0, targetY, 0],
      maxDistance,
    };
  }

  // iso / reset without custom photo yaw
  const yaw = (38 * Math.PI) / 180;
  const pitch = (28 * Math.PI) / 180;
  return {
    position: [
      Math.sin(yaw) * Math.cos(pitch) * baseDist * 1.05,
      targetY + Math.sin(pitch) * baseDist * 1.05,
      Math.cos(yaw) * Math.cos(pitch) * baseDist * 1.05,
    ],
    target: [0, targetY, 0],
    maxDistance,
  };
}
