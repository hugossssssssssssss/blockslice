import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  BLOCK_CATALOG,
  BLOCK_CATEGORIES,
  getBlockDef,
  searchBlocks,
} from '../data/catalog';
import { getSharedTextureLibrary } from '../rendering/textures';
import { useBuildStore } from '../state/useBuildStore';
import type { BlockCategory } from '../types/blueprint';

interface BlockPickerModalProps {
  open: boolean;
  title: string;
  selectedBlockId?: string | null;
  onSelect: (blockId: string) => void;
  onClose: () => void;
}

export function BlockPickerModal({
  open,
  title,
  selectedBlockId,
  onSelect,
  onClose,
}: BlockPickerModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<BlockCategory | 'all'>('all');
  const recentBlocks = useBuildStore((s) => s.recentBlocks);

  const results = useMemo(() => searchBlocks(query, category), [query, category]);

  if (!open) return null;

  const textures = getSharedTextureLibrary();

  const handlePick = (id: string) => {
    onSelect(id);
    setQuery('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0B0E14]/95 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="safe-pt border-b border-slate-800 bg-[#131822] px-4 pb-3 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-sm font-bold text-white">{title}</h2>
          <button
            type="button"
            aria-label="Fechar seletor de blocos"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F2736] text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Buscar entre ${BLOCK_CATALOG.length} blocos (PT-BR ou Inglês)...`}
            enterKeyHint="search"
            className="w-full rounded-xl border border-slate-700 bg-[#0B0E14] py-2 pl-9 pr-8 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`min-h-[34px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
              category === 'all'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-[#1F2736] text-slate-300'
            }`}
          >
            Todos
          </button>
          {BLOCK_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`min-h-[34px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                category === cat.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-[#1F2736] text-slate-300'
              }`}
            >
              {cat.labelPt}
            </button>
          ))}
        </div>
      </div>

      <div className="sheet-scroll safe-pb flex-1 px-4 py-3">
        {!query && category === 'all' && recentBlocks.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recentes
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {recentBlocks.map((id) => {
                const def = getBlockDef(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handlePick(id)}
                    className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-700/80 bg-[#131822] px-2.5 py-1.5"
                  >
                    <img
                      src={textures.getSwatchDataUrl(id)}
                      alt=""
                      className="pixelated h-7 w-7 rounded-md border border-slate-700"
                    />
                    <span className="max-w-[110px] truncate text-xs font-medium text-slate-200">
                      {def.namePt}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {results.map((block) => {
            const isSelected = block.id === selectedBlockId;
            return (
              <button
                key={block.id}
                type="button"
                onClick={() => handlePick(block.id)}
                className={`flex min-h-[54px] items-center gap-2.5 rounded-2xl border px-3 py-2 text-left transition ${
                  isSelected
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-slate-800 bg-[#131822]'
                }`}
              >
                <img
                  src={textures.getSwatchDataUrl(block.id)}
                  alt=""
                  className="pixelated h-9 w-9 shrink-0 rounded-lg border border-slate-700 bg-slate-900"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">{block.namePt}</div>
                  <div className="truncate text-[10px] text-slate-400">{block.nameEn}</div>
                </div>
              </button>
            );
          })}
        </div>

        {results.length === 0 && (
          <p className="py-12 text-center text-xs text-slate-500">
            Nenhum bloco encontrado para &ldquo;{query}&rdquo;.
          </p>
        )}
      </div>
    </div>
  );
}
