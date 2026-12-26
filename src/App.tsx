import { useCallback, useEffect, useMemo, useState } from 'react';
import { resolveAssetUrl } from './data/assets';
import { validateBlueprint } from './data/blueprint';
import {
  deleteLocalBuild,
  isLocalBuildSlug,
  listLocalBuildSummaries,
  loadLocalBuild,
  saveLocalBuild,
} from './data/localBuilds';
import { parseSchematicFile } from './data/schematicImporter';
import { useBuildCatalog } from './hooks/useBuildCatalog';
import { useBuildStore } from './state/useBuildStore';
import { LibraryScreen } from './components/LibraryScreen';
import { BuildViewerScreen } from './components/BuildViewerScreen';
import type { BuildSummary } from './types/blueprint';

function parseHashSlug(): string | null {
  const hash = window.location.hash;
  const match = hash.match(/^#\/build\/([a-z0-9-]+)$/i);
  return match ? match[1] : null;
}

export function App() {
  const catalog = useBuildCatalog();
  const [localBuilds, setLocalBuilds] = useState<BuildSummary[]>([]);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [activeSlug, setActiveSlug] = useState<string | null>(() => parseHashSlug());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingBuild, setLoadingBuild] = useState(false);

  const loadBuild = useBuildStore((s) => s.loadBuild);

  useEffect(() => {
    void listLocalBuildSummaries().then(setLocalBuilds);
  }, []);

  useEffect(() => {
    const onHash = () => setActiveSlug(parseHashSlug());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const allBuilds = useMemo(
    () => [...localBuilds, ...catalog.builds],
    [localBuilds, catalog.builds],
  );

  const openBuild = useCallback((summary: BuildSummary) => {
    window.location.hash = `#/build/${summary.slug}`;
    setActiveSlug(summary.slug);
  }, []);

  const handleImportSchematic = useCallback(
    async (file: File) => {
      setImporting(true);
      setImportError(null);
      try {
        const buffer = await file.arrayBuffer();
        const bp = parseSchematicFile(new Uint8Array(buffer), file.name, {
          slugPrefix: 'local-',
        });
        const summary = await saveLocalBuild(bp);
        const updated = await listLocalBuildSummaries();
        setLocalBuilds(updated);
        openBuild(summary);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Falha ao importar schematic.');
      } finally {
        setImporting(false);
      }
    },
    [openBuild],
  );

  const handleDeleteLocalBuild = useCallback(async (summary: BuildSummary) => {
    await deleteLocalBuild(summary.slug);
    const updated = await listLocalBuildSummaries();
    setLocalBuilds(updated);
  }, []);

  const goHome = useCallback(() => {
    window.location.hash = '';
    setActiveSlug(null);
    setLoadError(null);
  }, []);

  const summaryVersion = activeSlug
    ? allBuilds.find((b) => b.slug === activeSlug)?.version
    : undefined;

  useEffect(() => {
    if (!activeSlug) return;
    const loaded = useBuildStore.getState().blueprint;
    if (
      loaded &&
      loaded.slug === activeSlug &&
      (summaryVersion === undefined || loaded.version === summaryVersion)
    ) {
      return;
    }

    let cancelled = false;
    const isInitialLoad = !loaded || loaded.slug !== activeSlug;
    if (isInitialLoad) setLoadingBuild(true);
    setLoadError(null);

    const loader = isLocalBuildSlug(activeSlug)
      ? loadLocalBuild(activeSlug).then((bp) => {
          if (!bp) throw new Error('Schematic local não encontrado neste dispositivo.');
          return bp;
        })
      : fetch(resolveAssetUrl(`builds/${activeSlug}.json`)).then(async (res) => {
          if (!res.ok) throw new Error(`Construção não encontrada (${res.status})`);
          return res.json();
        });

    loader
      .then((raw) => {
        if (cancelled) return;
        const parsed = validateBlueprint(raw, { allowUnknownBlocks: true });
        if (!parsed.ok) {
          throw new Error(parsed.errors[0] ?? 'Blueprint inválido');
        }
        const current = useBuildStore.getState().blueprint;
        if (
          current &&
          current.slug === parsed.blueprint.slug &&
          current.version === parsed.blueprint.version
        ) {
          return;
        }
        loadBuild(parsed.blueprint);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Erro ao abrir construção');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBuild(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSlug, summaryVersion, loadBuild]);

  if (!activeSlug) {
    return (
      <LibraryScreen
        builds={allBuilds}
        loading={catalog.loading && localBuilds.length === 0}
        refreshing={catalog.refreshing}
        importing={importing}
        error={catalog.error}
        importError={importError}
        offline={catalog.offline}
        onRefresh={catalog.refresh}
        onImportSchematic={handleImportSchematic}
        onDeleteLocalBuild={handleDeleteLocalBuild}
        onSelectBuild={openBuild}
      />
    );
  }

  if (loadingBuild) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 bg-[#0B0E14] text-slate-300">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-sky-400" />
        <p className="text-xs">Abrindo blueprint...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 bg-[#0B0E14] px-6 text-center">
        <p className="text-sm font-semibold text-rose-300">{loadError}</p>
        <button
          type="button"
          onClick={goHome}
          className="min-h-[42px] rounded-xl bg-[#1F2736] px-4 text-xs font-semibold text-white"
        >
          Voltar para a biblioteca
        </button>
      </div>
    );
  }

  return <BuildViewerScreen onBack={goHome} />;
}

export default App;
