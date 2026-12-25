import { Eraser, ListChecks, Paintbrush, Pipette, RotateCw } from 'lucide-react';
import { getBlockDef } from '../data/catalog';
import { getSharedTextureLibrary } from '../rendering/textures';
import { useBuildStore, type EditTool } from '../state/useBuildStore';

interface EditorToolbar2DProps {
  onOpenBrushPicker: () => void;
  onOpenMaterials: () => void;
}

const TOOLS: readonly { id: EditTool; label: string; icon: typeof Paintbrush }[] = [
  { id: 'place', label: 'Colocar', icon: Paintbrush },
  { id: 'rotate', label: 'Girar', icon: RotateCw },
  { id: 'eyedropper', label: 'Conta-gotas', icon: Pipette },
  { id: 'erase', label: 'Apagar', icon: Eraser },
];

export function EditorToolbar2D({
  onOpenBrushPicker,
  onOpenMaterials,
}: EditorToolbar2DProps) {
  const activeTool = useBuildStore((s) => s.activeTool);
  const activeBrushId = useBuildStore((s) => s.activeBrushId);
  const setActiveTool = useBuildStore((s) => s.setActiveTool);

  const brushDef = getBlockDef(activeBrushId);
  const swatch = getSharedTextureLibrary().getSwatchDataUrl(activeBrushId);

  return (
    <div className="safe-pb fixed inset-x-0 bottom-0 z-30 border-t border-amber-500/35 bg-[#131822]/98 px-3 pb-2.5 pt-2.5 shadow-2xl backdrop-blur-xl">
      <div className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          onClick={onOpenBrushPicker}
          className="flex min-h-[42px] min-w-0 flex-1 items-center gap-2 rounded-xl border border-amber-500/40 bg-[#0B0E14] px-2.5 py-1.5 text-left"
        >
          <img
            src={swatch}
            alt=""
            className="pixelated h-7 w-7 shrink-0 rounded-md border border-slate-700"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-white">{brushDef.namePt}</div>
            <div className="truncate text-[10px] text-amber-300/80">Toque para trocar bloco</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenMaterials}
          className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1F2736] px-3 text-xs font-semibold text-slate-200 ring-1 ring-slate-700"
        >
          <ListChecks className="h-4 w-4 text-sky-400" />
          Materiais
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              aria-pressed={active}
              onClick={() => setActiveTool(tool.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold transition ${
                active
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-[#1F2736] text-slate-300'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
