import { useEffect, useRef } from 'react';
import { Scene3DController } from '../rendering/Scene3DController';
import { useBuildStore } from '../state/useBuildStore';

interface Viewport3DProps {
  onVoxelTap?: (key: string | null, clientPos: { x: number; y: number }) => void;
}

const PRESETS: readonly { id: 'iso' | 'front' | 'top' | 'reset'; label: string }[] = [
  { id: 'iso', label: 'Iso' },
  { id: 'front', label: 'Frente' },
  { id: 'top', label: 'Topo' },
  { id: 'reset', label: 'Reset' },
];

export function Viewport3D({ onVoxelTap }: Viewport3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Scene3DController | null>(null);
  const needsInitialSyncRef = useRef(true);
  const tapCbRef = useRef(onVoxelTap);
  tapCbRef.current = onVoxelTap;

  const blueprint = useBuildStore((s) => s.blueprint);
  const voxels = useBuildStore((s) => s.voxels);
  const voxelsVersion = useBuildStore((s) => s.voxelsVersion);
  const dirtyLayers = useBuildStore((s) => s.dirtyLayers);
  const currentY = useBuildStore((s) => s.currentY);
  const sliceMode = useBuildStore((s) => s.sliceMode);
  const highlightedBlockId = useBuildStore((s) => s.highlightedBlockId);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctrl = new Scene3DController(el, {
      onVoxelTap: (key, pos) => tapCbRef.current?.(key, pos),
    });
    controllerRef.current = ctrl;
    needsInitialSyncRef.current = true;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!blueprint || !controllerRef.current) return;
    controllerRef.current.setDimensions(blueprint.dimensions);
  }, [blueprint?.id, blueprint?.dimensions.x, blueprint?.dimensions.y, blueprint?.dimensions.z]);

  useEffect(() => {
    if (!controllerRef.current || !blueprint) return;
    const layers = needsInitialSyncRef.current ? 'all' : dirtyLayers;
    needsInitialSyncRef.current = false;
    controllerRef.current.syncVoxels(voxels, layers);
  }, [voxelsVersion, blueprint?.id]);

  useEffect(() => {
    controllerRef.current?.setSliceState(currentY, sliceMode, highlightedBlockId);
  }, [currentY, sliceMode, highlightedBlockId]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0B0E14]">
      <div ref={containerRef} className="h-full w-full" data-testid="viewport-3d" />
      <div className="pointer-events-auto absolute bottom-[calc(88px+env(safe-area-inset-bottom,0px))] left-3 z-10 flex items-center gap-1 rounded-full border border-slate-700/60 bg-[#131822]/90 p-1 backdrop-blur-md">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => controllerRef.current?.setCameraPreset(p.id)}
            className="min-h-[34px] rounded-full px-2.5 text-xs font-medium text-slate-300 transition active:bg-slate-700/80"
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
