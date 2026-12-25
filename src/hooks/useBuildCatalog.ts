import { useCallback, useEffect, useState } from 'react';
import { resolveAssetUrl } from '../data/assets';
import type { BuildIndex, BuildSummary } from '../types/blueprint';

export function useBuildCatalog() {
  const [builds, setBuilds] = useState<BuildSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  const fetchCatalog = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      if (isManual && 'serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }
      const url = resolveAssetUrl('builds/index.json');
      const res = await fetch(url, {
        cache: isManual ? 'no-cache' : 'default',
      });
      if (!res.ok) throw new Error(`Falha ao carregar biblioteca (${res.status})`);
      const data = (await res.json()) as BuildIndex;
      setBuilds(Array.isArray(data.builds) ? data.builds : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar construções');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchCatalog(false);
  }, [fetchCatalog]);

  useEffect(() => {
    const onOnline = () => {
      setOffline(false);
      void fetchCatalog(true);
    };
    const onOffline = () => setOffline(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void fetchCatalog(true);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [fetchCatalog]);

  const refresh = useCallback(() => fetchCatalog(true), [fetchCatalog]);

  return { builds, loading, refreshing, error, offline, refresh };
}
