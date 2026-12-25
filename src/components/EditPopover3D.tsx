import { ArrowLeftRight, RotateCw, Trash2, X } from 'lucide-react';
import { getBlockDef } from '../data/catalog';
import { formatVoxelStatePt } from '../data/blueprint';
import { getSharedTextureLibrary } from '../rendering/textures';
import { useBuildStore } from '../state/useBuildStore';

interface EditPopover3DProps {
  voxelKey: string | null;
  onSwapBlock: (voxelKey: string) => void;
  onClose: () => void;
}

export function EditPopover3D({ voxelKey, onSwapBlock, onClose }: EditPopover3DProps) {
  const voxels = useBuildStore((s) => s.voxels);
  const rotateVoxelAt = useBuildStore((s) => s.rotateVoxelAt);
  const eraseVoxelAt = useBuildStore((s) => s.eraseVoxelAt);

  if (!voxelKey) return null;
  const voxel = voxels.get(voxelKey);
  if (!voxel) return null;

  const def = getBlockDef(voxel.blockId);
  const swatch = getSharedTextureLibrary().getSwatchDataUrl(voxel.blockId);
  const statePt = formatVoxelStatePt(voxel.blockId, voxel.state);

  return (
    <div className="pointer-events-auto absolute bottom-[calc(88px+env(safe-area-inset-bottom,0px))] left-3 right-16 z-20 rounded-2xl border border-amber-500/50 bg-[#131822]/96 p-3 shadow-2xl backdrop-blur-md">
      <div className="flex items-center gap-2.5">
        <img
          src={swatch}
          alt=""
          className="pixelated h-9 w-9 shrink-0 rounded-lg border border-slate-700"
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-bold text-white">{def.namePt}</div>
          <div className="truncate text-[10px] text-slate-400">
            X:{voxel.x + 1} · Y:{voxel.y + 1} · Z:{voxel.z + 1}
            {statePt ? ` · ${statePt}` : ''}
          </div>
        </div>
        <button
          type="button"
          aria-label="Fechar ações do bloco"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onSwapBlock(voxelKey)}
          className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-amber-500 px-2 text-xs font-semibold text-slate-950"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Trocar bloco
        </button>
        <button
          type="button"
          onClick={() => rotateVoxelAt(voxelKey)}
          className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[#1F2736] px-2 text-xs font-semibold text-slate-100"
        >
          <RotateCw className="h-3.5 w-3.5" />
          Girar
        </button>
        <button
          type="button"
          onClick={() => {
            eraseVoxelAt(voxelKey);
            onClose();
          }}
          className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-rose-500/20 px-2 text-xs font-semibold text-rose-200 ring-1 ring-rose-500/40"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Apagar
        </button>
      </div>
    </div>
  );
}
