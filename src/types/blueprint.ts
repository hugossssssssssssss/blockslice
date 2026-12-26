export type BlockShape =
  | 'cube'
  | 'stairs'
  | 'slab'
  | 'pillar'
  | 'fence'
  | 'fence_gate'
  | 'wall'
  | 'pane'
  | 'door'
  | 'trapdoor'
  | 'lantern'
  | 'torch'
  | 'carpet'
  | 'bed'
  | 'cross'
  | 'button'
  | 'chain'
  | 'ladder'
  | 'flower_pot'
  | 'campfire'
  | 'sign';

export type BlockCategory = 'wood' | 'stone' | 'glass' | 'color' | 'nature' | 'utility';

export type TexturePattern =
  | 'planks'
  | 'log_side'
  | 'log_top'
  | 'stripped_log'
  | 'door'
  | 'trapdoor'
  | 'cobble'
  | 'mossy_cobble'
  | 'stone'
  | 'smooth_stone'
  | 'stone_bricks'
  | 'mossy_bricks'
  | 'deepslate_bricks'
  | 'deepslate_tiles'
  | 'bricks'
  | 'basalt'
  | 'copper'
  | 'glass'
  | 'terracotta'
  | 'concrete'
  | 'wool'
  | 'grass_top'
  | 'grass_side'
  | 'dirt'
  | 'sand'
  | 'leaves'
  | 'hay_side'
  | 'flower'
  | 'lantern'
  | 'torch'
  | 'campfire'
  | 'chain'
  | 'iron_bars'
  | 'ladder'
  | 'barrel'
  | 'chest'
  | 'crafting'
  | 'furnace'
  | 'bookshelf'
  | 'bed'
  | 'mushroom_red'
  | 'wart'
  | 'diorite'
  | 'calcite'
  | 'granite'
  | 'andesite'
  | 'tuff'
  | 'clay'
  | 'glazed_magenta'
  | 'crying_obsidian'
  | 'shroomlight'
  | 'amethyst'
  | 'cobweb'
  | 'snow'
  | 'ice'
  | 'gilded_blackstone'
  | 'unknown';

export interface BlockTextureSpec {
  pattern: TexturePattern;
  color: string;
  accent: string;
  topPattern?: TexturePattern;
  topColor?: string;
  bottomPattern?: TexturePattern;
  bottomColor?: string;
  transparent?: boolean;
}

export interface BlockDef {
  id: string;
  namePt: string;
  nameEn: string;
  category: BlockCategory;
  shape: BlockShape;
  stackSize: number;
  texture: BlockTextureSpec;
  isFallback?: boolean;
}

export type Facing = 'n' | 's' | 'e' | 'w';
export type SlabHalf = 'bottom' | 'top' | 'double';
export type Axis = 'x' | 'y' | 'z';

export interface VoxelState {
  facing?: Facing;
  half?: SlabHalf;
  axis?: Axis;
  hanging?: boolean;
  open?: boolean;
  part?: 'lower' | 'upper' | 'head' | 'foot';
}

export type VoxelTuple =
  | [x: number, y: number, z: number, paletteIndex: number]
  | [x: number, y: number, z: number, paletteIndex: number, state: VoxelState];

export interface ResolvedVoxel {
  x: number;
  y: number;
  z: number;
  blockId: string;
  state?: VoxelState;
}

export interface Dimensions {
  x: number;
  y: number;
  z: number;
}

export interface BuildSummary {
  id: string;
  slug: string;
  title: string;
  version: number;
  createdAt: string;
  updatedAt?: string;
  dimensions: Dimensions;
  totalBlocks: number;
  layerCount: number;
  referenceImages: string[];
  summary?: string;
  isLocal?: boolean;
}

export interface BuildIndex {
  schemaVersion: 1;
  updatedAt: string;
  builds: BuildSummary[];
}

export type AtmospherePresetId = 'gothic' | 'daylight' | 'golden' | 'night' | 'studio' | 'clean';
export type AtmosphereMode = 'photo' | AtmospherePresetId;
export type GroundStyle = 'grass' | 'stone' | 'snow' | 'gothic_mist' | 'studio' | 'none';

export interface BuildScenePreset {
  atmosphere?: AtmospherePresetId;
  skyTop?: string;
  skyHorizon?: string;
  skyBottom?: string;
  fogColor?: string;
  fogDensity?: number;
  groundStyle?: GroundStyle;
  groundColor?: string;
  groundEdgeColor?: string;
  sunDirection?: [number, number, number];
  sunColor?: string;
  sunIntensity?: number;
  ambientSky?: string;
  ambientGround?: string;
  ambientIntensity?: number;
  glowAccent?: string;
  cameraYawDeg?: number;
  cameraPitchDeg?: number;
}

export interface Blueprint {
  schemaVersion: 1;
  id: string;
  slug: string;
  title: string;
  version: number;
  createdAt: string;
  updatedAt?: string;
  dimensions: Dimensions;
  referenceImages: string[];
  reconstructionNotes?: string;
  summary?: string;
  scene?: BuildScenePreset;
  palette: string[];
  voxels: VoxelTuple[];
}

export interface MaterialEntry {
  blockId: string;
  def: BlockDef;
  count: number;
  stacksPrimary: string;
  continuationOnly?: boolean;
}

export interface BuildProgress {
  currentY: number;
  completedLayers: number[];
  collectedMaterials: Record<string, boolean>;
}

export interface LocalEditOverride {
  buildId: string;
  baseVersion: number;
  updatedAt: string;
  palette: string[];
  voxels: VoxelTuple[];
}
