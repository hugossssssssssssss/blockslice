import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Eye,
  Pencil,
  RotateCcw,
  Sun,
  Undo2,
} from 'lucide-react';
import { getBlockDef } from '../data/catalog';
import { useWakeLock } from '../hooks/useWakeLock';
import { useBuildStore, type SliceMode } from '../state/useBuildStore';
import { Viewport3D } from './Viewport3D';
import { Viewport2D } from './Viewport2D';
import { LayerRail } from './LayerRail';
import { InspectorPill } from './InspectorPill';
import { ReferenceModal } from './ReferenceModal';
import { MaterialsSheet, type SheetSnap } from './MaterialsSheet';
import { BlockPickerModal } from './BlockPickerModal';
import { EditorToolbar2D } from './EditorToolbar2D';
import { EditPopover3D } from './EditPopover3D';

interface BuildViewerScreenProps {
  onBack: () => void;
}

type PickerTarget =
  | { kind: 'brush' }
  | { kind: 'single-3d'; voxelKey: string }
  | { kind: 'global-swap'; fromBlockId: string }
  | null;

const SLICE_LABELS: Record<SliceMode, string> = {
  accumulated: 'Acumulado',
  layer: 'Só camada',
  full: 'Inteira',
};

export function BuildViewerScreen({ onBack }: BuildViewerScreenProps) {
  const [refOpen, setRefOpen] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [edit3DKey, setEdit3DKey] = useState<string | null>(null);
  const [sheetForceSnap, setSheetForceSnap] = useState<SheetSnap | null>(null);
  const [show2DMaterialsOverlay, setShow2DMaterialsOverlay] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);

  const wakeLock = useWakeLock();

  const blueprint = useBuildStore((s) => s.blueprint);
  const viewMode = useBuildStore((s) => s.viewMode);
  const sliceMode = useBuildStore((s) => s.sliceMode);
  const ghost2D = useBuildStore((s) => s.ghost2D);
  const editMode = useBuildStore((s) => s.editMode);
  const activeBrushId = useBuildStore((s) => s.activeBrushId);
  const voxels = useBuildStore((s) => s.voxels);
  const undoStack = useBuildStore((s) => s.undoStack);
  const hasLocalEdits = useBuildStore((s) => s.hasLocalEdits);
  const versionConflict = useBuildStore((s) => s.versionConflict);

  const setViewMode = useBuildStore((s) => s.setViewMode);
  const setSliceMode = useBuildStore((s) => s.setSliceMode);
  const toggleGhost2D = useBuildStore((s) => s.toggleGhost2D);
  const setEditMode = useBuildStore((s) => s.setEditMode);
  const setActiveBrush = useBuildStore((s) => s.setActiveBrush);
  const setInspectedVoxel = useBuildStore((s) => s.setInspectedVoxel);
  const replaceVoxelAt = useBuildStore((s) => s.replaceVoxelAt);
  const swapMaterialGlobal = useBuildStore((s) => s.swapMaterialGlobal);
  const undo = useBuildStore((s) => s.undo);
  const restoreOriginal = useBuildStore((s) => s.restoreOriginal);
  const resolveVersionConflict = useBuildStore((s) => s.resolveVersionConflict);

  if (!blueprint) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[#0B0E14] text-sm text-slate-400">
        Carregando construção...
      </div>
    );
  }

  const cycleSlice = () => {
    const order: SliceMode[] = ['accumulated', 'layer', 'full'];
    setSliceMode(order[(order.indexOf(sliceMode) + 1) % order.length]);
  };

  const handle3DTap = (key: string | null) => {
    if (editMode) {
      setEdit3DKey(key);
    } else {
      setInspectedVoxel(key);
    }
  };

  const toggleEdit = () => {
    setEdit3DKey(null);
    setShow2DMaterialsOverlay(false);
    setEditMode(!editMode);
  };

  const handlePickerSelect = (blockId: string) => {
    if (!pickerTarget) return;
    if (pickerTarget.kind === 'brush') {
      setActiveBrush(blockId);
    } else if (pickerTarget.kind === 'single-3d') {
      replaceVoxelAt(pickerTarget.voxelKey, blockId);
    } else if (pickerTarget.kind === 'global-swap') {
      swapMaterialGlobal(pickerTarget.fromBlockId, blockId);
    }
  };

  const pickerTitle =
    pickerTarget?.kind === 'global-swap'
      ? `Trocar todo(a) ${getBlockDef(pickerTarget.fromBlockId).namePt} por:`
      : pickerTarget?.kind === 'single-3d'
        ? 'Trocar este bloco por:'
        : 'Escolher bloco do pincel';

  const pickerSelected =
    pickerTarget?.kind === 'brush'
      ? activeBrushId
      : pickerTarget?.kind === 'single-3d'
        ? voxels.get(pickerTarget.voxelKey)?.blockId ?? null
        : pickerTarget?.kind === 'global-swap'
          ? pickerTarget.fromBlockId
          : null;

  const show2DEditorToolbar = editMode && viewMode === '2d' && !show2DMaterialsOverlay;

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#0B0E14] text-slate-100">
      {/* Top Chrome Bar */}
      <header
        className={`safe-pt z-20 border-b px-3 pb-2 pt-2 backdrop-blur-md transition-colors ${
          editMode
            ? 'border-amber-500/40 bg-amber-950/50'
            : 'border-slate-800/80 bg-[#131822]/92'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Voltar para biblioteca"
              onClick={onBack}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1F2736] text-slate-200"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-white">{blueprint.title}</h1>
              <p className="text-[10px] text-slate-400">
                {blueprint.dimensions.x}×{blueprint.dimensions.y}×{blueprint.dimensions.z}
                {editMode ? ' · Modo Edição' : ''}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {blueprint.referenceImages.length > 0 && (
              <button
                type="button"
                aria-label="Ver foto de referência"
                onClick={() => setRefOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F2736] text-slate-200"
              >
                <Camera className="h-4 w-4" />
              </button>
            )}

            {wakeLock.supported && (
              <button
                type="button"
                aria-label={wakeLock.active ? 'Desativar tela acesa' : 'Manter tela acesa'}
                aria-pressed={wakeLock.active}
                onClick={() => void wakeLock.toggle()}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                  wakeLock.active
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                    : 'bg-[#1F2736] text-slate-300'
                }`}
              >
                <Sun className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              aria-pressed={editMode}
              disabled={versionConflict !== null}
              onClick={toggleEdit}
              className={`flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition disabled:opacity-40 ${
                editMode
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-[#1F2736] text-slate-200'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              {editMode ? 'Concluir' : 'Editar'}
            </button>
          </div>
        </div>

        {/* Sub-bar: 3D/2D Switch + Slice Mode / Edit Undo Bar */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-xl bg-[#0B0E14] p-0.5 ring-1 ring-slate-800">
              <button
                type="button"
                onClick={() => {
                  setEdit3DKey(null);
                  setShow2DMaterialsOverlay(false);
                  setViewMode('3d');
                }}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-bold transition ${
                  viewMode === '3d' ? 'bg-sky-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                3D
              </button>
              <button
                type="button"
                onClick={() => {
                  setEdit3DKey(null);
                  setShow2DMaterialsOverlay(false);
                  setViewMode('2d');
                }}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-bold transition ${
                  viewMode === '2d' ? 'bg-sky-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                2D
              </button>
            </div>

            {viewMode === '3d' ? (
              <button
                type="button"
                onClick={cycleSlice}
                className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#1F2736] px-2.5 text-xs font-medium text-slate-200"
              >
                <Eye className="h-3.5 w-3.5 text-sky-400" />
                {SLICE_LABELS[sliceMode]}
              </button>
            ) : (
              <button
                type="button"
                aria-pressed={ghost2D}
                onClick={toggleGhost2D}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition ${
                  ghost2D
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                    : 'bg-[#1F2736] text-slate-400'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Fantasma Y-1
              </button>
            )}
          </div>

          {editMode && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Desfazer"
                disabled={undoStack.length === 0}
                onClick={undo}
                className="flex min-h-[36px] items-center gap-1 rounded-xl bg-[#1F2736] px-2.5 text-xs font-medium text-slate-100 disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Desfazer
              </button>
              {hasLocalEdits && (
                <button
                  type="button"
                  aria-label="Restaurar original"
                  onClick={() => setConfirmRestore(true)}
                  className="flex min-h-[36px] items-center gap-1 rounded-xl bg-rose-500/20 px-2.5 text-xs font-medium text-rose-200 ring-1 ring-rose-500/35"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Remote Version Conflict Banner */}
      {versionConflict && (
        <div className="z-20 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="flex-1">
              <p className="font-semibold">
                Nova versão disponível (v{versionConflict.remoteVersion})
              </p>
              <p className="mt-0.5 text-amber-200/85">
                Você tem edições locais feitas na v{versionConflict.localBaseVersion}. O que deseja
                fazer?
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => resolveVersionConflict('keep-local')}
                  className="min-h-[36px] rounded-xl bg-amber-500 px-3 text-xs font-semibold text-slate-950"
                >
                  Manter minhas edições
                </button>
                <button
                  type="button"
                  onClick={() => resolveVersionConflict('use-remote')}
                  className="min-h-[36px] rounded-xl bg-[#1F2736] px-3 text-xs font-semibold text-white ring-1 ring-slate-600"
                >
                  Carregar nova versão
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Viewport Area */}
      <div className="relative min-h-0 flex-1">
        {viewMode === '3d' ? <Viewport3D onVoxelTap={handle3DTap} /> : <Viewport2D />}

        <InspectorPill />
        <LayerRail />

        {editMode && viewMode === '3d' && (
          <EditPopover3D
            voxelKey={edit3DKey}
            onSwapBlock={(key) => setPickerTarget({ kind: 'single-3d', voxelKey: key })}
            onClose={() => setEdit3DKey(null)}
          />
        )}
      </div>

      {/* Bottom Surface: either 2D Editor Toolbar OR Materials Bottom Sheet */}
      {show2DEditorToolbar ? (
        <EditorToolbar2D
          onOpenBrushPicker={() => setPickerTarget({ kind: 'brush' })}
          onOpenMaterials={() => {
            setShow2DMaterialsOverlay(true);
            setSheetForceSnap('half');
          }}
        />
      ) : (
        <MaterialsSheet
          forceSnap={sheetForceSnap}
          onForceSnapConsumed={() => setSheetForceSnap(null)}
          onRequestGlobalSwap={(fromBlockId) =>
            setPickerTarget({ kind: 'global-swap', fromBlockId })
          }
          onCollapsed={() => {
            if (show2DMaterialsOverlay) setShow2DMaterialsOverlay(false);
          }}
        />
      )}

      {/* Bilingual Block Picker Modal */}
      <BlockPickerModal
        open={pickerTarget !== null}
        title={pickerTitle}
        selectedBlockId={pickerSelected}
        onSelect={handlePickerSelect}
        onClose={() => setPickerTarget(null)}
      />

      {/* Reference Photos Modal */}
      <ReferenceModal
        open={refOpen}
        title={blueprint.title}
        version={blueprint.version}
        images={blueprint.referenceImages}
        notes={blueprint.reconstructionNotes}
        onClose={() => setRefOpen(false)}
      />

      {/* Restore Original Confirmation Dialog */}
      {confirmRestore && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl border border-slate-700 bg-[#131822] p-5 shadow-2xl">
            <h2 className="text-base font-bold text-white">Restaurar construção original?</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              Todas as edições locais feitas neste celular serão descartadas e a versão publicada
              voltará ao estado original.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRestore(false)}
                className="min-h-[42px] rounded-xl bg-[#1F2736] px-4 text-xs font-semibold text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  restoreOriginal();
                  setConfirmRestore(false);
                }}
                className="min-h-[42px] rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white"
              >
                Sim, restaurar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
