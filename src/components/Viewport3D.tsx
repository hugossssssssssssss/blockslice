import { useEffect, useRef, useState } from 'react';
import { Compass, Grid2x2, Layers, Moon, Sparkles, Sun } from 'lucide-react';
import { Scene3DController } from '../rendering/Scene3DController';
import { useBuildStore, type SliceMode } from '../state/useBuildStore';
import type { AtmosphereMode } from '../types/blueprint';
import type { CameraPresetId } from '../rendering/atmosphere';

interface Viewport3DProps {
  onVoxelTap?: (key: string | null, clientPos: { x: number; y: number }) => void;
}

const CAMERA_CYCLE: readonly { id: CameraPresetId; label: string }[] = [
  { id: 'photo', label: 'Foto' },
  { id: 'iso', label: 'Iso' },
  { id: 'front', label: 'Frente' },
  { id: 'top', label: 'Topo' },
];

const ATMOSPHERE_CYCLE: readonly { id: AtmosphereMode; label: string }[] = [
  { id: 'photo', label: 'Cena' },
  { id: 'daylight', label: 'Dia' },
  { id: 'night', label: 'Noite' },
  { id: 'clean', label: 'Limpo' },
];

const SLICE_CYCLE: readonly { id: SliceMode; label: string }[] = [
  { id: 'full', label: 'Inteira' },
  { id: 'accumulated', label: 'Camadas' },
  { id: 'layer', label: 'Só Y' },
];

function AtmosphereIcon({ mode }: { mode: AtmosphereMode }) {
  if (mode === 'daylight') return <Sun className="h-3.5 w-3.5 text-amber-300" />;
  if (mode === 'night') return <Moon className="h-3.5 w-3.5 text-indigo-300" />;
  if (mode === 'clean') return <Grid2x2 className="h-3.5 w-3.5 text-slate-300" />;
  return <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />;
}

export function Viewport3D({ onVoxelTap }: Viewport3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const statsRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Scene3DController | null>(null);
  const needsInitialSyncRef = useRef(true);
  const tapCbRef = useRef(onVoxelTap);
  tapCbRef.current = onVoxelTap;

  const [camIdx, setCamIdx] = useState(0);

  const blueprint = useBuildStore((s) => s.blueprint);
  const voxels = useBuildStore((s) => s.voxels);
  const voxelsVersion = useBuildStore((s) => s.voxelsVersion);
  const dirtyLayers = useBuildStore((s) => s.dirtyLayers);
  const currentY = useBuildStore((s) => s.currentY);
  const sliceMode = useBuildStore((s) => s.sliceMode);
  const setSliceMode = useBuildStore((s) => s.setSliceMode);
  const atmosphereMode = useBuildStore((s) => s.atmosphereMode);
  const setAtmosphereMode = useBuildStore((s) => s.setAtmosphereMode);
  const highlightedBlockId = useBuildStore((s) => s.highlightedBlockId);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctrl = new Scene3DController(el, {
      onVoxelTap: (key, pos) => tapCbRef.current?.(key, pos),
      onStats: (st) => {
        if (statsRef.current) {
          statsRef.current.textContent = `${st.fps} fps · ${st.calls} dc`;
        }
      },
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
    setCamIdx(0);
    controllerRef.current.setDimensions(blueprint.dimensions, blueprint.scene);
  }, [
    blueprint?.id,
    blueprint?.version,
    blueprint?.dimensions.x,
    blueprint?.dimensions.y,
    blueprint?.dimensions.z,
  ]);

  useEffect(() => {
    if (!controllerRef.current) return;
    controllerRef.current.setAtmosphereMode(atmosphereMode);
  }, [atmosphereMode, blueprint?.id, blueprint?.version]);

  useEffect(() => {
    if (!controllerRef.current || !blueprint) return;
    const layers = needsInitialSyncRef.current ? 'all' : dirtyLayers;
    needsInitialSyncRef.current = false;
    controllerRef.current.syncVoxels(voxels, layers);
  }, [voxelsVersion, blueprint?.id]);

  useEffect(() => {
    controllerRef.current?.setSliceState(currentY, sliceMode, highlightedBlockId);
  }, [currentY, sliceMode, highlightedBlockId]);

  const cycleSlice = () => {
    const idx = SLICE_CYCLE.findIndex((s) => s.id === sliceMode);
    setSliceMode(SLICE_CYCLE[(idx + 1) % SLICE_CYCLE.length].id);
  };

  const cycleAtmosphere = () => {
    const idx = ATMOSPHERE_CYCLE.findIndex((a) => a.id === atmosphereMode);
    setAtmosphereMode(ATMOSPHERE_CYCLE[(idx + 1) % ATMOSPHERE_CYCLE.length].id);
  };

  const cycleCamera = () => {
    const next = (camIdx + 1) % CAMERA_CYCLE.length;
    setCamIdx(next);
    controllerRef.current?.setCameraPreset(CAMERA_CYCLE[next].id);
  };

  const activeSlice = SLICE_CYCLE.find((s) => s.id === sliceMode) ?? SLICE_CYCLE[0];
  const activeAtmo = ATMOSPHERE_CYCLE.find((a) => a.id === atmosphereMode) ?? ATMOSPHERE_CYCLE[0];
  const activeCam = CAMERA_CYCLE[camIdx] ?? CAMERA_CYCLE[0];

  return (
    <div className="relative h-full w-full touch-none select-none overflow-hidden bg-[#0B0E14]">
      <div ref={containerRef} className="h-full w-full touch-none select-none" data-testid="viewport-3d" />
      <div
        ref={statsRef}
        className="pointer-events-none absolute left-2.5 top-2 z-10 rounded-md bg-black/45 px-1.5 py-0.5 font-mono text-[10px] text-slate-300/85"
      />

      {/* Single ultra-compact floating HUD pill (no backdrop-blur over WebGL for silky mobile FPS) */}
      <div className="pointer-events-auto absolute bottom-[calc(70px+env(safe-area-inset-bottom,0px))] left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-[#111622]/94 p-1 shadow-lg">
        <button
          type="button"
          aria-label={`Modo de visualização: ${activeSlice.label}`}
          onClick={cycleSlice}
          className={`flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
            sliceMode !== 'full'
              ? 'bg-sky-500 text-slate-950'
              : 'text-slate-100 active:bg-white/10'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          {activeSlice.label}
        </button>

        <div className="h-4 w-px bg-white/12" />

        <button
          type="button"
          aria-label={`Iluminação: ${activeAtmo.label}`}
          onClick={cycleAtmosphere}
          className="flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-100 transition active:bg-white/10"
        >
          <AtmosphereIcon mode={atmosphereMode} />
          {activeAtmo.label}
        </button>

        <div className="h-4 w-px bg-white/12" />

        <button
          type="button"
          aria-label={`Ângulo da câmera: ${activeCam.label}`}
          onClick={cycleCamera}
          className="flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-100 transition active:bg-white/10"
        >
          <Compass className="h-3.5 w-3.5 text-sky-300" />
          {activeCam.label}
        </button>
      </div>
    </div>
  );
}
