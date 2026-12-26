import { useEffect, useRef, useState } from 'react';
import { Box, Download, FileUp, Layers, RefreshCw, Trash2, WifiOff, X } from 'lucide-react';
import { resolveAssetUrl } from '../data/assets';
import { listEditedBuildIds, loadProgress } from '../data/storage';
import type { BuildSummary } from '../types/blueprint';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface LibraryScreenProps {
  builds: BuildSummary[];
  loading: boolean;
  refreshing: boolean;
  importing?: boolean;
  error: string | null;
  importError?: string | null;
  offline: boolean;
  onRefresh: () => Promise<void>;
  onImportSchematic?: (file: File) => Promise<void>;
  onDeleteLocalBuild?: (build: BuildSummary) => Promise<void>;
  onSelectBuild: (build: BuildSummary) => void;
}

const IOS_TIP_DISMISSED_KEY = 'blockslice:ios-tip-dismissed';

export function LibraryScreen({
  builds,
  loading,
  refreshing,
  importing = false,
  error,
  importError = null,
  offline,
  onRefresh,
  onImportSchematic,
  onDeleteLocalBuild,
  onSelectBuild,
}: LibraryScreenProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosTip, setShowIosTip] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const dismissed = localStorage.getItem(IOS_TIP_DISMISSED_KEY) === '1';
    if (isIos && !isStandalone && !dismissed) {
      setShowIosTip(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const editedIds = listEditedBuildIds();

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportSchematic) return;
    await onImportSchematic(file);
  };

  return (
    <div className="flex h-[100dvh] flex-col bg-[#0B0E14] text-slate-100">
      <header className="safe-pt border-b border-slate-800/80 bg-[#131822]/95 px-4 pb-3 pt-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/35">
              <Layers className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-bold tracking-tight text-white">BlockSlice</h1>
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  v1.6
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Construções Minecraft por camada</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {offline && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-300 ring-1 ring-amber-500/30">
                <WifiOff className="h-3 w-3" />
                Offline
              </span>
            )}
            <input
              ref={fileInputRef}
              type="file"
              aria-label="Importar arquivo schematic (.litematic, .schem, .nbt)"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/35 transition active:bg-emerald-500/25 disabled:opacity-60"
            >
              <FileUp className={`h-3.5 w-3.5 ${importing ? 'animate-pulse' : ''}`} />
              {importing ? 'Lendo...' : 'Importar'}
            </button>
            <button
              type="button"
              aria-label="Atualizar biblioteca"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1F2736] px-2.5 text-xs font-medium text-slate-200 ring-1 ring-slate-700/70 transition active:bg-slate-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="sheet-scroll safe-pb flex-1 px-4 py-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-4 pb-6">
          {deferredPrompt && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
              <div className="text-xs text-emerald-100">
                <p className="font-semibold">Instalar BlockSlice na tela inicial</p>
                <p className="text-emerald-200/80">Abre em tela cheia e funciona offline.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleInstall()}
                className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-slate-950"
              >
                <Download className="h-3.5 w-3.5" />
                Instalar
              </button>
            </div>
          )}

          {showIosTip && (
            <div className="flex items-start justify-between gap-3 rounded-2xl border border-sky-500/25 bg-sky-500/10 px-4 py-3 text-xs text-sky-100">
              <p>
                No iPhone: toque em <strong>Compartilhar</strong> e depois em{' '}
                <strong>Adicionar à Tela de Início</strong> para usar como app.
              </p>
              <button
                type="button"
                aria-label="Fechar dica"
                onClick={() => {
                  localStorage.setItem(IOS_TIP_DISMISSED_KEY, '1');
                  setShowIosTip(false);
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sky-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {(error || importError) && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {importError ?? error}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#131822]/75 px-3.5 py-2.5 text-[11px] text-slate-400">
            <span>
              Tem o arquivo original? Toque em <strong className="text-emerald-300">Importar</strong>{' '}
              para abrir <code className="text-slate-200">.litematic</code>,{' '}
              <code className="text-slate-200">.schem</code> ou{' '}
              <code className="text-slate-200">.nbt</code> 100% bloco a bloco offline.
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-56 animate-pulse rounded-2xl border border-slate-800 bg-[#131822]"
                />
              ))}
            </div>
          ) : builds.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#131822] p-8 text-center">
              <Box className="mx-auto mb-3 h-8 w-8 text-slate-500" />
              <p className="text-sm font-medium text-slate-200">Nenhuma construção publicada</p>
              <p className="mt-1 text-xs text-slate-400">
                Envie uma foto de construção no Antigravity e toque em Atualizar.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {builds.map((build) => {
                const prog = loadProgress(build.id);
                const doneCount = prog.completedLayers.filter((l) => l < build.layerCount).length;
                const pct =
                  build.layerCount > 0 ? Math.round((doneCount / build.layerCount) * 100) : 0;
                const cover = build.referenceImages[0]
                  ? resolveAssetUrl(build.referenceImages[0], build.version)
                  : null;
                const isEdited = editedIds.has(build.id);

                return (
                  <div
                    key={build.id}
                    className="relative flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#131822]"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectBuild(build)}
                      className="group flex flex-1 flex-col text-left transition active:bg-slate-800/40"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0F141E]">
                        {cover ? (
                          <img
                            src={cover}
                            alt={build.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#131B29] to-[#0B0E14] text-slate-500">
                            <Box className="h-9 w-9 text-emerald-400/70" />
                            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                              Schematic 1:1
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#131822] to-transparent" />
                        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                          {build.isLocal && (
                            <span className="rounded-full bg-emerald-500/90 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                              Importado
                            </span>
                          )}
                        </div>
                        <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                          {isEdited && (
                            <span className="rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                              Editado
                            </span>
                          )}
                          <span className="rounded-full bg-[#0B0E14]/85 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200 backdrop-blur-sm">
                            {build.dimensions.x}×{build.dimensions.y}×{build.dimensions.z}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-1 flex-col gap-2.5 px-4 pb-4 pt-1">
                        <div className={build.isLocal ? 'pr-9' : ''}>
                          <h2 className="text-sm font-semibold text-white">{build.title}</h2>
                          {build.summary && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">
                              {build.summary}
                            </p>
                          )}
                        </div>

                        <div className="mt-auto space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>{build.totalBlocks.toLocaleString('pt-BR')} blocos</span>
                            <span className={pct === 100 ? 'font-semibold text-emerald-400' : ''}>
                              {doneCount} / {build.layerCount} camadas
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </button>

                    {build.isLocal && onDeleteLocalBuild && (
                      <button
                        type="button"
                        aria-label={`Remover ${build.title}`}
                        onClick={() => {
                          if (window.confirm(`Remover "${build.title}" deste dispositivo?`)) {
                            void onDeleteLocalBuild(build);
                          }
                        }}
                        className="absolute bottom-11 right-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-[#1F2736]/90 text-slate-400 ring-1 ring-slate-700/70 transition active:bg-rose-500/20 active:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
