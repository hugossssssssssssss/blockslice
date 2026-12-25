import { X } from 'lucide-react';
import { getBlockDef } from '../data/catalog';
import { formatVoxelStatePt } from '../data/blueprint';
import { getSharedTextureLibrary } from '../rendering/textures';
import { useBuildStore } from '../state/useBuildStore';

export function InspectorPill() {
  const inspectedKey = useBuildStore((s) => s.inspectedVoxelKey);
  const editMode = useBuildStore((s) => s.editMode);
  const voxels = useBuildStore((s) => s.voxels);
  const setInspectedVoxel = useBuildStore((s) => s.setInspectedVoxel);

  if (!inspectedKey || editMode) return null;
  const voxel = voxels.get(inspectedKey);
  if (!voxel) return null;

  const def = getBlockDef(voxel.blockId);
  const swatch = getSharedTextureLibrary().getSwatchDataUrl(voxel.blockId);
  const statePt = formatVoxelStatePt(voxel.blockId, voxel.state);

  return (
    <div className="pointer-events-auto absolute left-3 right-16 top-28 z-20 flex items-center gap-2.5 rounded-2xl border border-slate-700/70 bg-[#131822]/95 px-3 py-2 shadow-xl backdrop-blur-md">
      <img
        src={swatch}
        alt=""
        className="pixelated h-9 w-9 shrink-0 rounded-lg border border-slate-700 bg-slate-900"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5">
          <span className="truncate text-xs font-semibold text-white">{def.namePt}</span>
          <span className="truncate text-[10px] text-slate-400">{def.nameEn}</span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-300">
          <span className="font-mono text-sky-400">
            X:{voxel.x + 1} · Y:{voxel.y + 1} · Z:{voxel.z + 1}
          </span>
          {statePt && <span className="text-slate-400">{statePt}</span>}
        </div>
      </div>
      <button
        type="button"
        aria-label="Fechar inspetor"
        onClick={() => setInspectedVoxel(null)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 active:bg-slate-800"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
