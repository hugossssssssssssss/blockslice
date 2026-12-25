import { useCallback, useEffect, useState } from 'react';
import { resolveAssetUrl } from './data/assets';
import { validateBlueprint } from './data/blueprint';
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
  const [activeSlug, setActiveSlug] = useState<string | null>(() => parseHashSlug());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingBuild, setLoadingBuild] = useState(false);

  const loadBuild = useBuildStore((s) => s.loadBuild);

  useEffect(() => {
    const onHash = () => setActiveSlug(parseHashSlug());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const openBuild = useCallback((summary: BuildSummary) => {
    window.location.hash = `#/build/${summary.slug}`;
    setActiveSlug(summary.slug);
  }, []);

  const goHome = useCallback(() => {
    window.location.hash = '';
    setActiveSlug(null);
    setLoadError(null);
  }, []);

  const summaryVersion = activeSlug
    ? catalog.builds.find((b) => b.slug === activeSlug)?.version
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

    const url = resolveAssetUrl(`builds/${activeSlug}.json`);

    fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Construção não encontrada (${res.status})`);
        return res.json();
      })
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
        builds={catalog.builds}
        loading={catalog.loading}
        refreshing={catalog.refreshing}
        error={catalog.error}
        offline={catalog.offline}
        onRefresh={catalog.refresh}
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
