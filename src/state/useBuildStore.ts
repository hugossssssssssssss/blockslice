import { create } from 'zustand';
import {
  cycleVoxelOrientation,
  packVoxels,
  unpackVoxels,
  voxelKey,
} from '../data/blueprint';
import { normalizeStateForBlock } from '../data/catalog';
import {
  clearLocalOverride,
  defaultProgress,
  hasVersionConflict,
  loadLocalOverride,
  loadProgress,
  loadRecentBlocks,
  pushRecentBlock,
  saveLocalOverride,
  saveProgress,
} from '../data/storage';
import type {
  AtmosphereMode,
  Blueprint,
  BuildProgress,
  ResolvedVoxel,
  VoxelTuple,
} from '../types/blueprint';

export type ViewMode = '3d' | '2d';
export type SliceMode = 'accumulated' | 'layer' | 'full';
export type EditTool = 'place' | 'rotate' | 'eyedropper' | 'erase';

export interface VersionConflict {
  localBaseVersion: number;
  remoteVersion: number;
}

interface UndoEntry {
  palette: string[];
  voxels: VoxelTuple[];
  affectedLayers: number[] | 'all';
}

const MAX_UNDO = 50;

export interface BuildStoreState {
  blueprint: Blueprint | null;
  voxels: Map<string, ResolvedVoxel>;
  voxelsVersion: number;
  dirtyLayers: number[] | 'all';
  currentY: number;
  viewMode: ViewMode;
  sliceMode: SliceMode;
  atmosphereMode: AtmosphereMode;
  ghost2D: boolean;
  highlightedBlockId: string | null;
  inspectedVoxelKey: string | null;
  editMode: boolean;
  activeTool: EditTool;
  activeBrushId: string;
  recentBlocks: string[];
  undoStack: UndoEntry[];
  hasLocalEdits: boolean;
  versionConflict: VersionConflict | null;
  progress: BuildProgress;

  resetStore: () => void;
  loadBuild: (bp: Blueprint) => void;
  setCurrentY: (y: number) => void;
  setViewMode: (mode: ViewMode) => void;
  setSliceMode: (mode: SliceMode) => void;
  setAtmosphereMode: (mode: AtmosphereMode) => void;
  toggleGhost2D: () => void;
  toggleHighlight: (blockId: string | null) => void;
  setInspectedVoxel: (key: string | null) => void;
  setEditMode: (enabled: boolean) => void;
  setActiveTool: (tool: EditTool) => void;
  setActiveBrush: (blockId: string) => void;
  applyCellEdit: (x: number, z: number) => void;
  rotateVoxelAt: (key: string) => void;
  replaceVoxelAt: (key: string, blockId: string) => void;
  eraseVoxelAt: (key: string) => void;
  swapMaterialGlobal: (fromBlockId: string, toBlockId: string) => void;
  undo: () => void;
  restoreOriginal: () => void;
  toggleLayerCompleted: (y: number) => void;
  toggleMaterialCollected: (blockId: string) => void;
  resolveVersionConflict: (choice: 'keep-local' | 'use-remote') => void;
}

function clampY(y: number, bp: Blueprint | null): number {
  if (!bp) return 0;
  return Math.max(0, Math.min(bp.dimensions.y - 1, Math.round(y)));
}

function cloneVoxelMap(src: Map<string, ResolvedVoxel>): Map<string, ResolvedVoxel> {
  const copy = new Map<string, ResolvedVoxel>();
  for (const [k, v] of src.entries()) {
    copy.set(k, { ...v, state: v.state ? { ...v.state } : undefined });
  }
  return copy;
}

function commitMutation(
  state: BuildStoreState,
  nextVoxels: Map<string, ResolvedVoxel>,
  affectedLayers: number[] | 'all',
  extra?: Partial<BuildStoreState>,
): Partial<BuildStoreState> {
  const bp = state.blueprint;
  if (!bp) return {};

  const prevSnapshot = packVoxels(state.voxels);
  const undoStack = [
    ...state.undoStack,
    { ...prevSnapshot, affectedLayers },
  ].slice(-MAX_UNDO);

  const nextPacked = packVoxels(nextVoxels);
  saveLocalOverride(bp.id, {
    buildId: bp.id,
    baseVersion: bp.version,
    updatedAt: new Date().toISOString(),
    palette: nextPacked.palette,
    voxels: nextPacked.voxels,
  });

  return {
    voxels: nextVoxels,
    voxelsVersion: state.voxelsVersion + 1,
    dirtyLayers: affectedLayers,
    undoStack,
    hasLocalEdits: true,
    ...extra,
  };
}

const INITIAL_STATE = {
  blueprint: null as Blueprint | null,
  voxels: new Map<string, ResolvedVoxel>(),
  voxelsVersion: 0,
  dirtyLayers: 'all' as number[] | 'all',
  currentY: 0,
  viewMode: '3d' as ViewMode,
  sliceMode: 'accumulated' as SliceMode,
  atmosphereMode: 'photo' as AtmosphereMode,
  ghost2D: true,
  highlightedBlockId: null as string | null,
  inspectedVoxelKey: null as string | null,
  editMode: false,
  activeTool: 'place' as EditTool,
  activeBrushId: 'minecraft:oak_planks',
  recentBlocks: [] as string[],
  undoStack: [] as UndoEntry[],
  hasLocalEdits: false,
  versionConflict: null as VersionConflict | null,
  progress: defaultProgress(),
};

export const useBuildStore = create<BuildStoreState>((set, get) => ({
  ...INITIAL_STATE,

  resetStore: () => {
    set({
      ...INITIAL_STATE,
      voxels: new Map(),
      recentBlocks: loadRecentBlocks(),
      progress: defaultProgress(),
    });
  },

  loadBuild: (bp) => {
    const progress = loadProgress(bp.id);
    const clampedY = clampY(progress.currentY, bp);
    const override = loadLocalOverride(bp.id);
    const conflict = hasVersionConflict(override, bp.version)
      ? { localBaseVersion: override!.baseVersion, remoteVersion: bp.version }
      : null;

    const voxels = override ? unpackVoxels(override) : unpackVoxels(bp);
    const firstBlock = bp.palette[0] ?? 'minecraft:oak_planks';

    const startInFull = clampedY === 0 && progress.completedLayers.length === 0;

    set({
      blueprint: bp,
      voxels,
      voxelsVersion: get().voxelsVersion + 1,
      dirtyLayers: 'all',
      currentY: clampedY,
      viewMode: '3d',
      sliceMode: startInFull ? 'full' : 'accumulated',
      atmosphereMode: 'photo',
      ghost2D: true,
      highlightedBlockId: null,
      inspectedVoxelKey: null,
      editMode: false,
      activeTool: 'place',
      activeBrushId: firstBlock,
      recentBlocks: loadRecentBlocks(),
      undoStack: [],
      hasLocalEdits: override !== null,
      versionConflict: conflict,
      progress: { ...progress, currentY: clampedY },
    });
  },

  setCurrentY: (y) => {
    const { blueprint, progress, sliceMode } = get();
    const clamped = clampY(y, blueprint);
    const nextProgress = { ...progress, currentY: clamped };
    if (blueprint) saveProgress(blueprint.id, nextProgress);
    set({
      currentY: clamped,
      sliceMode: sliceMode === 'full' ? 'accumulated' : sliceMode,
      inspectedVoxelKey: null,
      progress: nextProgress,
    });
  },

  setViewMode: (mode) => set({ viewMode: mode, inspectedVoxelKey: null }),

  setSliceMode: (mode) => set({ sliceMode: mode }),

  setAtmosphereMode: (mode) => set({ atmosphereMode: mode }),

  toggleGhost2D: () => set((s) => ({ ghost2D: !s.ghost2D })),

  toggleHighlight: (blockId) =>
    set((s) => ({
      highlightedBlockId:
        blockId === null || s.highlightedBlockId === blockId ? null : blockId,
    })),

  setInspectedVoxel: (key) => set({ inspectedVoxelKey: key }),

  setEditMode: (enabled) =>
    set((s) => ({
      editMode: enabled && s.versionConflict === null,
      inspectedVoxelKey: null,
    })),

  setActiveTool: (tool) => set({ activeTool: tool }),

  setActiveBrush: (blockId) => {
    const recentBlocks = pushRecentBlock(blockId);
    set({ activeBrushId: blockId, recentBlocks });
  },

  applyCellEdit: (x, z) => {
    const state = get();
    if (!state.editMode || !state.blueprint || state.versionConflict !== null) return;
    const { x: dx, z: dz } = state.blueprint.dimensions;
    if (x < 0 || z < 0 || x >= dx || z >= dz) return;

    const y = state.currentY;
    const key = voxelKey(x, y, z);
    const existing = state.voxels.get(key);

    if (state.activeTool === 'eyedropper') {
      if (existing) {
        const recentBlocks = pushRecentBlock(existing.blockId);
        set({
          activeBrushId: existing.blockId,
          activeTool: 'place',
          recentBlocks,
        });
      }
      return;
    }

    if (state.activeTool === 'erase') {
      if (!existing) return;
      const next = cloneVoxelMap(state.voxels);
      next.delete(key);
      set(commitMutation(state, next, [y]));
      return;
    }

    if (state.activeTool === 'rotate') {
      if (!existing) return;
      const rotated = cycleVoxelOrientation(existing.blockId, existing.state);
      const next = cloneVoxelMap(state.voxels);
      next.set(key, { ...existing, state: rotated });
      set(commitMutation(state, next, [y]));
      return;
    }

    // Tool === 'place'
    const next = cloneVoxelMap(state.voxels);
    if (existing && existing.blockId === state.activeBrushId) {
      const cycled = cycleVoxelOrientation(existing.blockId, existing.state);
      next.set(key, { ...existing, state: cycled });
    } else {
      const normalized = normalizeStateForBlock(state.activeBrushId, existing?.state);
      next.set(key, {
        x,
        y,
        z,
        blockId: state.activeBrushId,
        state: normalized,
      });
    }
    set(commitMutation(state, next, [y]));
  },

  rotateVoxelAt: (key) => {
    const state = get();
    if (!state.editMode || !state.blueprint || state.versionConflict !== null) return;
    const existing = state.voxels.get(key);
    if (!existing) return;
    const next = cloneVoxelMap(state.voxels);
    next.set(key, {
      ...existing,
      state: cycleVoxelOrientation(existing.blockId, existing.state),
    });
    set(commitMutation(state, next, [existing.y]));
  },

  replaceVoxelAt: (key, blockId) => {
    const state = get();
    if (!state.editMode || !state.blueprint || state.versionConflict !== null) return;
    const existing = state.voxels.get(key);
    if (!existing) return;
    const next = cloneVoxelMap(state.voxels);
    next.set(key, {
      ...existing,
      blockId,
      state: normalizeStateForBlock(blockId, existing.state),
    });
    const recentBlocks = pushRecentBlock(blockId);
    set(commitMutation(state, next, [existing.y], { recentBlocks }));
  },

  eraseVoxelAt: (key) => {
    const state = get();
    if (!state.editMode || !state.blueprint || state.versionConflict !== null) return;
    const existing = state.voxels.get(key);
    if (!existing) return;
    const next = cloneVoxelMap(state.voxels);
    next.delete(key);
    set(
      commitMutation(state, next, [existing.y], {
        inspectedVoxelKey: state.inspectedVoxelKey === key ? null : state.inspectedVoxelKey,
      }),
    );
  },

  swapMaterialGlobal: (fromBlockId, toBlockId) => {
    const state = get();
    if (!state.editMode || !state.blueprint || state.versionConflict !== null || fromBlockId === toBlockId) return;

    const next = cloneVoxelMap(state.voxels);
    const touchedLayers = new Set<number>();
    for (const [key, voxel] of next.entries()) {
      if (voxel.blockId !== fromBlockId) continue;
      touchedLayers.add(voxel.y);
      next.set(key, {
        ...voxel,
        blockId: toBlockId,
        state: normalizeStateForBlock(toBlockId, voxel.state),
      });
    }
    if (touchedLayers.size === 0) return;

    const recentBlocks = pushRecentBlock(toBlockId);
    const highlightedBlockId =
      state.highlightedBlockId === fromBlockId ? toBlockId : state.highlightedBlockId;
    set(
      commitMutation(state, next, Array.from(touchedLayers), {
        recentBlocks,
        highlightedBlockId,
      }),
    );
  },

  undo: () => {
    const state = get();
    if (!state.blueprint || state.versionConflict !== null || state.undoStack.length === 0) return;
    const prev = state.undoStack[state.undoStack.length - 1];
    const remaining = state.undoStack.slice(0, -1);
    const restored = unpackVoxels(prev);

    saveLocalOverride(state.blueprint.id, {
      buildId: state.blueprint.id,
      baseVersion: state.blueprint.version,
      updatedAt: new Date().toISOString(),
      palette: prev.palette,
      voxels: prev.voxels,
    });

    set({
      voxels: restored,
      voxelsVersion: state.voxelsVersion + 1,
      dirtyLayers: prev.affectedLayers,
      undoStack: remaining,
      hasLocalEdits: true,
    });
  },

  restoreOriginal: () => {
    const state = get();
    if (!state.blueprint) return;
    clearLocalOverride(state.blueprint.id);
    set({
      voxels: unpackVoxels(state.blueprint),
      voxelsVersion: state.voxelsVersion + 1,
      dirtyLayers: 'all',
      undoStack: [],
      hasLocalEdits: false,
      versionConflict: null,
      inspectedVoxelKey: null,
    });
  },

  toggleLayerCompleted: (y) => {
    const { blueprint, progress } = get();
    if (!blueprint) return;
    const exists = progress.completedLayers.includes(y);
    const completedLayers = exists
      ? progress.completedLayers.filter((l) => l !== y)
      : [...progress.completedLayers, y].sort((a, b) => a - b);
    const nextProgress = { ...progress, completedLayers };
    saveProgress(blueprint.id, nextProgress);
    set({ progress: nextProgress });
  },

  toggleMaterialCollected: (blockId) => {
    const { blueprint, progress } = get();
    if (!blueprint) return;
    const collectedMaterials = {
      ...progress.collectedMaterials,
      [blockId]: !progress.collectedMaterials[blockId],
    };
    const nextProgress = { ...progress, collectedMaterials };
    saveProgress(blueprint.id, nextProgress);
    set({ progress: nextProgress });
  },

  resolveVersionConflict: (choice) => {
    const state = get();
    if (!state.blueprint) return;

    if (choice === 'use-remote') {
      clearLocalOverride(state.blueprint.id);
      set({
        voxels: unpackVoxels(state.blueprint),
        voxelsVersion: state.voxelsVersion + 1,
        dirtyLayers: 'all',
        undoStack: [],
        hasLocalEdits: false,
        versionConflict: null,
      });
      return;
    }

    // keep-local: re-stamp baseVersion to remote version so conflict clears
    const packed = packVoxels(state.voxels);
    saveLocalOverride(state.blueprint.id, {
      buildId: state.blueprint.id,
      baseVersion: state.blueprint.version,
      updatedAt: new Date().toISOString(),
      palette: packed.palette,
      voxels: packed.voxels,
    });
    set({ versionConflict: null, hasLocalEdits: true });
  },
}));
