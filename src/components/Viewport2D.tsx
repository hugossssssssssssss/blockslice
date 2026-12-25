import { useEffect, useRef } from 'react';
import { Maximize2 } from 'lucide-react';
import { Canvas2DController } from '../rendering/Canvas2DController';
import { voxelKey } from '../data/blueprint';
import { useBuildStore } from '../state/useBuildStore';

export function Viewport2D() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Canvas2DController | null>(null);

  const blueprint = useBuildStore((s) => s.blueprint);
  const voxels = useBuildStore((s) => s.voxels);
  const voxelsVersion = useBuildStore((s) => s.voxelsVersion);
  const currentY = useBuildStore((s) => s.currentY);
  const ghost2D = useBuildStore((s) => s.ghost2D);
  const highlightedBlockId = useBuildStore((s) => s.highlightedBlockId);
  const inspectedVoxelKey = useBuildStore((s) => s.inspectedVoxelKey);
  const editMode = useBuildStore((s) => s.editMode);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const ctrl = new Canvas2DController(el, {
      onCellTap: (x, z) => {
        const st = useBuildStore.getState();
        if (st.editMode) {
          st.applyCellEdit(x, z);
        } else {
          const key = voxelKey(x, st.currentY, z);
          st.setInspectedVoxel(st.voxels.has(key) ? key : null);
        }
      },
    });
    controllerRef.current = ctrl;

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!blueprint || !controllerRef.current) return;
    controllerRef.current.setState({
      dimensions: blueprint.dimensions,
      voxels,
      currentY,
      ghost2D,
      highlightedBlockId,
      inspectedVoxelKey,
      editMode,
    });
  }, [
    blueprint,
    voxels,
    voxelsVersion,
    currentY,
    ghost2D,
    highlightedBlockId,
    inspectedVoxelKey,
    editMode,
  ]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0B0E14]">
      <div ref={containerRef} className="h-full w-full" data-testid="viewport-2d" />
      <button
        type="button"
        onClick={() => controllerRef.current?.fitToView()}
        className="pointer-events-auto absolute bottom-[calc(88px+env(safe-area-inset-bottom,0px))] left-3 z-10 flex min-h-[38px] items-center gap-1.5 rounded-full border border-slate-700/60 bg-[#131822]/90 px-3 text-xs font-medium text-slate-200 backdrop-blur-md active:bg-slate-700/80"
      >
        <Maximize2 className="h-3.5 w-3.5" />
        Centralizar
      </button>
    </div>
  );
}
