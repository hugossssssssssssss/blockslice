import { computeMaterials, unpackVoxels } from './blueprint';
import { clearLocalOverride } from './storage';
import type { Blueprint, BuildSummary } from '../types/blueprint';

const DB_NAME = 'blockslice-local-builds';
const DB_VERSION = 1;
const STORE_NAME = 'builds';
const SUMMARIES_KEY = 'blockslice:local-summaries';
const PROGRESS_PREFIX = 'blockslice:progress:';

// Fallback in-memory store for environments without IndexedDB (e.g. jsdom / restricted private mode)
const memoryStore = new Map<string, Blueprint>();

export function isLocalBuildSlug(slug: string): boolean {
  return slug.startsWith('local-');
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slug' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Falha ao abrir banco local.'));
  });
}

function readSummariesCache(): BuildSummary[] {
  try {
    const raw = localStorage.getItem(SUMMARIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BuildSummary[]) : [];
  } catch {
    return [];
  }
}

function writeSummariesCache(summaries: BuildSummary[]): void {
  try {
    localStorage.setItem(SUMMARIES_KEY, JSON.stringify(summaries));
  } catch {
    // Ignore quota issues
  }
}

export function buildSummaryFromBlueprint(bp: Blueprint): BuildSummary {
  const voxels = unpackVoxels(bp);
  const materials = computeMaterials(voxels.values(), 'total');
  const totalBlocks = materials.reduce((sum, m) => sum + m.count, 0);
  return {
    id: bp.id,
    slug: bp.slug,
    title: bp.title,
    version: bp.version,
    createdAt: bp.createdAt,
    updatedAt: bp.updatedAt,
    dimensions: bp.dimensions,
    totalBlocks,
    layerCount: bp.dimensions.y,
    referenceImages: bp.referenceImages,
    summary: bp.summary,
    isLocal: true,
  };
}

export async function listLocalBuildSummaries(): Promise<BuildSummary[]> {
  if (!hasIndexedDb()) {
    return readSummariesCache().filter((s) => memoryStore.has(s.slug));
  }
  try {
    const db = await openDb();
    const builds = await new Promise<Blueprint[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as Blueprint[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const summaries = builds
      .map(buildSummaryFromBlueprint)
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    writeSummariesCache(summaries);
    return summaries;
  } catch {
    return readSummariesCache();
  }
}

export async function saveLocalBuild(blueprint: Blueprint): Promise<BuildSummary> {
  const existing = await listLocalBuildSummaries();
  const usedSlugs = new Set(existing.map((b) => b.slug));

  const base = blueprint.slug.startsWith('local-') ? blueprint.slug : `local-${blueprint.slug}`;
  let uniqueSlug = base;
  let counter = 2;
  while (usedSlugs.has(uniqueSlug)) {
    uniqueSlug = `${base}-${counter++}`;
  }

  const normalized: Blueprint = {
    ...blueprint,
    id: uniqueSlug,
    slug: uniqueSlug,
  };
  const summary = buildSummaryFromBlueprint(normalized);

  if (hasIndexedDb()) {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(normalized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Erro ao salvar schematic localmente.'));
    });
    db.close();
  } else {
    memoryStore.set(uniqueSlug, normalized);
  }

  writeSummariesCache([summary, ...existing.filter((s) => s.slug !== uniqueSlug)]);
  return summary;
}

export async function loadLocalBuild(slug: string): Promise<Blueprint | null> {
  if (!hasIndexedDb()) {
    return memoryStore.get(slug) ?? null;
  }
  try {
    const db = await openDb();
    const found = await new Promise<Blueprint | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(slug);
      req.onsuccess = () => resolve((req.result as Blueprint | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return found;
  } catch {
    return memoryStore.get(slug) ?? null;
  }
}

export async function deleteLocalBuild(slug: string): Promise<void> {
  memoryStore.delete(slug);
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(slug);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // Ignore cleanup errors
    }
  }
  const remaining = readSummariesCache().filter((s) => s.slug !== slug);
  writeSummariesCache(remaining);
  clearLocalOverride(slug);
  try {
    localStorage.removeItem(`${PROGRESS_PREFIX}${slug}`);
  } catch {
    // Ignore
  }
}

export function clearMemoryLocalBuildsForTest(): void {
  memoryStore.clear();
  writeSummariesCache([]);
}
