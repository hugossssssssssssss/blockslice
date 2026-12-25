import { Check, Minus, Plus } from 'lucide-react';
import { useBuildStore } from '../state/useBuildStore';

export function LayerRail() {
  const blueprint = useBuildStore((s) => s.blueprint);
  const currentY = useBuildStore((s) => s.currentY);
  const completedLayers = useBuildStore((s) => s.progress.completedLayers);
  const setCurrentY = useBuildStore((s) => s.setCurrentY);
  const toggleLayerCompleted = useBuildStore((s) => s.toggleLayerCompleted);

  if (!blueprint) return null;

  const maxY = Math.max(0, blueprint.dimensions.y - 1);
  const isCompleted = completedLayers.includes(currentY);

  const handleToggleDone = () => {
    navigator.vibrate?.(10);
    toggleLayerCompleted(currentY);
  };

  return (
    <div
      className="pointer-events-auto absolute right-2.5 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-2xl border border-slate-700/60 bg-[#131822]/92 p-1.5 shadow-xl backdrop-blur-md"
      style={{ touchAction: 'none' }}
    >
      <div className="px-1 text-center">
        <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
          Camada
        </div>
        <div className="font-mono text-xs font-bold text-white">
          {currentY + 1}
          <span className="text-slate-500">/{blueprint.dimensions.y}</span>
        </div>
      </div>

      <button
        type="button"
        aria-label="Subir camada"
        disabled={currentY >= maxY}
        onClick={() => setCurrentY(currentY + 1)}
        className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F2736] text-slate-100 disabled:opacity-35"
      >
        <Plus className="h-4 w-4" />
      </button>

      <div className="flex h-36 w-10 items-center justify-center py-1">
        <input
          type="range"
          aria-label="Selecionar camada Y"
          min={0}
          max={maxY}
          step={1}
          value={currentY}
          onChange={(e) => setCurrentY(Number(e.target.value))}
          className="h-2 w-32 -rotate-90 cursor-pointer accent-sky-400"
          style={{ touchAction: 'none' }}
        />
      </div>

      <button
        type="button"
        aria-label="Descer camada"
        disabled={currentY <= 0}
        onClick={() => setCurrentY(currentY - 1)}
        className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F2736] text-slate-100 disabled:opacity-35"
      >
        <Minus className="h-4 w-4" />
      </button>

      <button
        type="button"
        aria-label={isCompleted ? 'Desmarcar camada concluída' : 'Marcar camada concluída'}
        onClick={handleToggleDone}
        className={`mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl transition ${
          isCompleted
            ? 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/40'
            : 'bg-[#1F2736] text-slate-300 ring-1 ring-slate-700'
        }`}
      >
        <Check className="h-4 w-4 stroke-[2.5]" />
      </button>
    </div>
  );
}
