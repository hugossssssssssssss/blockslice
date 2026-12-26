import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { computeMaterials, getVoxelsForLayer } from '../data/blueprint';
import { getBlockDef } from '../data/catalog';
import { getSharedTextureLibrary } from '../rendering/textures';
import { useBuildStore } from '../state/useBuildStore';

export type SheetSnap = 'collapsed' | 'half' | 'full';

interface MaterialsSheetProps {
  initialSnap?: SheetSnap;
  forceSnap?: SheetSnap | null;
  onForceSnapConsumed?: () => void;
  onRequestGlobalSwap?: (blockId: string) => void;
  onCollapsed?: () => void;
}

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function MaterialsSheet({
  initialSnap = 'collapsed',
  forceSnap = null,
  onForceSnapConsumed,
  onRequestGlobalSwap,
  onCollapsed,
}: MaterialsSheetProps) {
  const [snap, setSnap] = useState<SheetSnap>(initialSnap);
  const [scope, setScope] = useState<'layer' | 'total'>('layer');
  const [search, setSearch] = useState('');
  const [hideCollected, setHideCollected] = useState(false);
  const dragStartY = useRef<number | null>(null);

  useEffect(() => {
    if (forceSnap) {
      setSnap(forceSnap);
      onForceSnapConsumed?.();
    }
  }, [forceSnap, onForceSnapConsumed]);

  const blueprint = useBuildStore((s) => s.blueprint);
  const voxels = useBuildStore((s) => s.voxels);
  const voxelsVersion = useBuildStore((s) => s.voxelsVersion);
  const currentY = useBuildStore((s) => s.currentY);
  const sliceMode = useBuildStore((s) => s.sliceMode);
  const highlightedBlockId = useBuildStore((s) => s.highlightedBlockId);
  const collected = useBuildStore((s) => s.progress.collectedMaterials);
  const editMode = useBuildStore((s) => s.editMode);
  const toggleHighlight = useBuildStore((s) => s.toggleHighlight);
  const toggleMaterialCollected = useBuildStore((s) => s.toggleMaterialCollected);

  const layerVoxels = useMemo(
    () => getVoxelsForLayer(voxels, currentY),
    [voxels, voxelsVersion, currentY],
  );

  const materials = useMemo(() => {
    return scope === 'layer'
      ? computeMaterials(layerVoxels, 'layer')
      : computeMaterials(voxels.values(), 'total');
  }, [scope, layerVoxels, voxels, voxelsVersion]);

  const filtered = useMemo(() => {
    const tokens = stripAccents(search).split(/\s+/).filter(Boolean);
    return materials.filter((entry) => {
      if (hideCollected && collected[entry.blockId]) return false;
      if (tokens.length === 0) return true;
      const hay = stripAccents(`${entry.def.namePt} ${entry.def.nameEn} ${entry.blockId}`);
      return tokens.every((t) => hay.includes(t));
    });
  }, [materials, search, hideCollected, collected]);

  if (!blueprint) return null;

  const textures = getSharedTextureLibrary();
  const activeHighlightDef = highlightedBlockId ? getBlockDef(highlightedBlockId) : null;

  const heightClass =
    snap === 'full'
      ? 'h-[82dvh]'
      : snap === 'half'
        ? 'h-[48dvh]'
        : 'h-[calc(58px+env(safe-area-inset-bottom,0px))]';

  const updateSnap = (next: SheetSnap | ((prev: SheetSnap) => SheetSnap)) => {
    setSnap((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (resolved === 'collapsed' && prev !== 'collapsed') {
        onCollapsed?.();
      }
      return resolved;
    });
  };

  const cycleSnap = () => {
    updateSnap((prev) =>
      prev === 'collapsed' ? 'half' : prev === 'half' ? 'full' : 'collapsed',
    );
  };

  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartY.current = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return;
    const dy = e.clientY - dragStartY.current;
    dragStartY.current = null;
    if (Math.abs(dy) < 20) {
      cycleSnap();
      return;
    }
    if (dy < -24) {
      updateSnap((prev) => (prev === 'collapsed' ? 'half' : 'full'));
    } else if (dy > 24) {
      updateSnap((prev) => (prev === 'full' ? 'half' : 'collapsed'));
    }
  };

  const onHandlePointerCancel = () => {
    dragStartY.current = null;
  };

  return (
    <section
      aria-label="Lista de materiais"
      className={`safe-pb fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-3xl border-t border-slate-700/70 bg-[#131822]/98 shadow-2xl backdrop-blur-xl transition-[height] duration-200 ease-out ${heightClass}`}
    >
      {/* Drag Handle & Summary Header */}
      <div
        data-testid="sheet-drag-handle"
        onPointerDown={onHandlePointerDown}
        onPointerUp={onHandlePointerUp}
        onPointerCancel={onHandlePointerCancel}
        style={{ touchAction: 'none' }}
        className="flex shrink-0 cursor-grab flex-col px-4 pb-1.5 pt-1.5 active:cursor-grabbing"
      >
        <div className="mx-auto mb-1.5 h-1 w-9 rounded-full bg-slate-600/80" />
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            {activeHighlightDef ? (
              <div className="flex items-center gap-1.5 text-xs text-sky-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-semibold">
                  Destaque: {activeHighlightDef.namePt}
                </span>
                <button
                  type="button"
                  aria-label="Limpar destaque"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleHighlight(null);
                  }}
                  className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/20 text-sky-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-white">
                  {sliceMode === 'full'
                    ? 'Materiais'
                    : `Camada ${currentY + 1}/${blueprint.dimensions.y}`}
                </span>
                <span className="text-xs text-slate-400">
                  · {sliceMode === 'full' ? voxels.size : layerVoxels.length} blocos
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label={snap === 'collapsed' ? 'Expandir materiais' : 'Recolher materiais'}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              updateSnap((prev) => (prev === 'collapsed' ? 'half' : 'collapsed'));
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/8 text-slate-300"
          >
            {snap === 'collapsed' ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Sheet Content */}
      {snap !== 'collapsed' && (
        <div className="flex min-h-0 flex-1 flex-col border-t border-slate-800/80 px-4 pt-2.5">
          {/* Tabs + Hide Collected */}
          <div className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-2 rounded-xl bg-[#0B0E14] p-1 ring-1 ring-slate-800">
              <button
                type="button"
                onClick={() => setScope('layer')}
                className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold transition ${
                  scope === 'layer'
                    ? 'bg-[#1F2736] text-white shadow-sm'
                    : 'text-slate-400'
                }`}
              >
                Camada atual
              </button>
              <button
                type="button"
                onClick={() => setScope('total')}
                className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold transition ${
                  scope === 'total'
                    ? 'bg-[#1F2736] text-white shadow-sm'
                    : 'text-slate-400'
                }`}
              >
                Construção inteira
              </button>
            </div>

            <button
              type="button"
              aria-label="Ocultar coletados"
              aria-pressed={hideCollected}
              onClick={() => setHideCollected((v) => !v)}
              className={`flex min-h-[40px] items-center gap-1 rounded-xl px-2.5 text-xs font-medium ring-1 transition ${
                hideCollected
                  ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/40'
                  : 'bg-[#1F2736] text-slate-300 ring-slate-700/70'
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ocultar</span>
            </button>
          </div>

          {/* Search */}
          <div className="relative mt-2.5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar bloco (PT-BR ou Inglês)..."
              enterKeyHint="search"
              className="w-full rounded-xl border border-slate-700/70 bg-[#0B0E14] py-2 pl-9 pr-8 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Material List */}
          <div className="sheet-scroll mt-2.5 flex-1 space-y-1.5 pb-4">
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Nenhum bloco encontrado nesta visualização.
              </p>
            ) : (
              filtered.map((entry) => {
                const isCollected = Boolean(collected[entry.blockId]);
                const isHighlighted = highlightedBlockId === entry.blockId;
                const swatch = textures.getSwatchDataUrl(entry.blockId);

                return (
                  <div
                    key={entry.blockId}
                    onClick={() => {
                      toggleHighlight(entry.blockId);
                      if (snap === 'full') setSnap('half');
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleHighlight(entry.blockId);
                      }
                    }}
                    className={`flex min-h-[54px] cursor-pointer items-center gap-2.5 rounded-2xl border px-2.5 py-2 transition ${
                      isHighlighted
                        ? 'border-sky-400/80 bg-sky-500/15'
                        : 'border-slate-800/80 bg-[#0F141E]'
                    } ${isCollected ? 'opacity-55' : ''}`}
                  >
                    <button
                      type="button"
                      aria-label={`Marcar ${entry.def.namePt} como coletado`}
                      aria-pressed={isCollected}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMaterialCollected(entry.blockId);
                      }}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
                        isCollected
                          ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                          : 'border-slate-600 bg-[#131822] text-transparent'
                      }`}
                    >
                      <Check className="h-4 w-4 stroke-[3]" />
                    </button>

                    <img
                      src={swatch}
                      alt=""
                      className="pixelated h-9 w-9 shrink-0 rounded-lg border border-slate-700/80 bg-slate-900"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`truncate text-xs font-semibold ${
                            isCollected ? 'text-slate-400 line-through' : 'text-white'
                          }`}
                        >
                          {entry.def.namePt}
                        </span>
                        {entry.continuationOnly && (
                          <span className="shrink-0 rounded bg-slate-700/80 px-1.5 py-0.5 text-[9px] font-medium text-slate-300">
                            cont.
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[10px] text-slate-400">{entry.def.nameEn}</p>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono text-xs font-bold text-slate-100">
                        {entry.stacksPrimary}
                      </div>
                      {entry.count >= entry.def.stackSize && entry.def.stackSize > 1 && (
                        <div className="font-mono text-[10px] text-slate-500">{entry.count}</div>
                      )}
                    </div>

                    {editMode && onRequestGlobalSwap && (
                      <button
                        type="button"
                        aria-label={`Trocar ${entry.def.namePt} na construção inteira`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestGlobalSwap(entry.blockId);
                        }}
                        className="ml-1 flex h-9 items-center gap-1 rounded-xl bg-amber-500/20 px-2 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/40"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        Trocar
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
}
