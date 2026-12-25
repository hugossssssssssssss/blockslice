import type { BuildProgress, LocalEditOverride } from '../types/blueprint';

const PROGRESS_PREFIX = 'blockslice:progress:';
const OVERRIDE_PREFIX = 'blockslice:override:';
const RECENT_BLOCKS_KEY = 'blockslice:recent-blocks';

function safeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function defaultProgress(): BuildProgress {
  return {
    currentY: 0,
    completedLayers: [],
    collectedMaterials: {},
  };
}

export function loadProgress(buildId: string): BuildProgress {
  const storage = safeStorage();
  if (!storage) return defaultProgress();
  try {
    const raw = storage.getItem(`${PROGRESS_PREFIX}${buildId}`);
    if (!raw) return defaultProgress();
    const parsed = JSON.parse(raw) as Partial<BuildProgress>;
    return {
      currentY: typeof parsed.currentY === 'number' && parsed.currentY >= 0 ? parsed.currentY : 0,
      completedLayers: Array.isArray(parsed.completedLayers)
        ? parsed.completedLayers.filter((n): n is number => typeof n === 'number')
        : [],
      collectedMaterials:
        parsed.collectedMaterials && typeof parsed.collectedMaterials === 'object'
          ? parsed.collectedMaterials
          : {},
    };
  } catch {
    return defaultProgress();
  }
}

export function saveProgress(buildId: string, progress: BuildProgress): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(`${PROGRESS_PREFIX}${buildId}`, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalOverride(buildId: string): LocalEditOverride | null {
  const storage = safeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${OVERRIDE_PREFIX}${buildId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalEditOverride;
    if (
      !parsed ||
      parsed.buildId !== buildId ||
      typeof parsed.baseVersion !== 'number' ||
      !Array.isArray(parsed.palette) ||
      !Array.isArray(parsed.voxels)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalOverride(buildId: string, override: LocalEditOverride): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(`${OVERRIDE_PREFIX}${buildId}`, JSON.stringify(override));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalOverride(buildId: string): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(`${OVERRIDE_PREFIX}${buildId}`);
  } catch {
    // Ignore
  }
}

export function hasVersionConflict(
  override: LocalEditOverride | null,
  remoteVersion: number,
): boolean {
  return override !== null && override.baseVersion !== remoteVersion;
}

export function listEditedBuildIds(): Set<string> {
  const storage = safeStorage();
  const ids = new Set<string>();
  if (!storage) return ids;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(OVERRIDE_PREFIX)) {
      ids.add(key.slice(OVERRIDE_PREFIX.length));
    }
  }
  return ids;
}

export function loadRecentBlocks(): string[] {
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_BLOCKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

export function pushRecentBlock(blockId: string): string[] {
  const next = [blockId, ...loadRecentBlocks().filter((id) => id !== blockId)].slice(0, 8);
  const storage = safeStorage();
  try {
    storage?.setItem(RECENT_BLOCKS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}
