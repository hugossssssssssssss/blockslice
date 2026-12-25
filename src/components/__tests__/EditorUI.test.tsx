import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockPickerModal } from '../BlockPickerModal';
import { BuildViewerScreen } from '../BuildViewerScreen';
import { useBuildStore } from '../../state/useBuildStore';
import { voxelKey } from '../../data/blueprint';
import type { Blueprint } from '../../types/blueprint';

vi.mock('../Viewport3D', () => ({
  Viewport3D: ({ onVoxelTap }: { onVoxelTap?: (k: string | null) => void }) => (
    <button
      type="button"
      data-testid="mock-tap-3d-voxel"
      onClick={() => onVoxelTap?.('0,0,0')}
    >
      Tap 3D Voxel
    </button>
  ),
}));

vi.mock('../Viewport2D', () => ({
  Viewport2D: () => <div data-testid="mock-viewport-2d" />,
}));

const EDIT_BP: Blueprint = {
  schemaVersion: 1,
  id: 'edit-demo',
  slug: 'edit-demo',
  title: 'Casa Teste',
  version: 1,
  createdAt: '2026-12-25T20:00:00Z',
  dimensions: { x: 5, y: 3, z: 5 },
  referenceImages: [],
  palette: ['minecraft:oak_planks', 'minecraft:spruce_stairs'],
  voxels: [
    [0, 0, 0, 0],
    [1, 0, 0, 0],
    [0, 1, 0, 1, { facing: 'n', half: 'bottom' }],
  ],
};

describe('EditorUI workflow', () => {
  beforeEach(() => {
    localStorage.clear();
    useBuildStore.getState().resetStore();
    useBuildStore.getState().loadBuild(EDIT_BP);
  });

  it('BlockPickerModal searches bilingually and selects a block', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <BlockPickerModal
        open
        title="Escolher bloco"
        selectedBlockId="minecraft:oak_planks"
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    const search = screen.getByPlaceholderText(/Buscar entre/i);
    fireEvent.change(search, { target: { value: 'escadas pinheiro' } });
    expect(screen.getByText('Escadas de Pinheiro')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'oak door' } });
    fireEvent.click(screen.getByText('Porta de Carvalho'));
    expect(onSelect).toHaveBeenCalledWith('minecraft:oak_door');
  });

  it('wires 2D editor toolbar, 3D tap popover, global material swap, undo, and restore confirmation', () => {
    render(<BuildViewerScreen onBack={() => {}} />);

    // Enter Edit mode
    fireEvent.click(screen.getByRole('button', { name: /Editar/i }));
    expect(screen.getByRole('button', { name: /Desfazer/i })).toBeDisabled();

    // Switch to 2D -> 2D editor toolbar appears with all 4 tools
    fireEvent.click(screen.getByRole('button', { name: '2D' }));
    expect(screen.getByRole('button', { name: /Colocar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Girar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Conta-gotas/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Apagar/i })).toBeInTheDocument();

    // Switch back to 3D -> tap voxel -> quick popover appears -> erase voxel
    fireEvent.click(screen.getByRole('button', { name: '3D' }));
    fireEvent.click(screen.getByTestId('mock-tap-3d-voxel'));
    expect(screen.getByRole('button', { name: /Trocar bloco/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Apagar/i }));
    expect(useBuildStore.getState().voxels.has(voxelKey(0, 0, 0))).toBe(false);

    // Undo restores erased voxel
    fireEvent.click(screen.getByRole('button', { name: /Desfazer/i }));
    expect(useBuildStore.getState().voxels.has(voxelKey(0, 0, 0))).toBe(true);

    // Expand MaterialsSheet and perform Global Material Swap on Oak Planks -> Birch Planks
    fireEvent.click(screen.getByRole('button', { name: /Expandir materiais/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /Trocar Tábuas de Carvalho na construção inteira/i }),
    );
    const pickerSearch = screen.getByPlaceholderText(/Buscar entre/i);
    fireEvent.change(pickerSearch, { target: { value: 'birch planks' } });
    fireEvent.click(screen.getByText('Tábuas de Bétula'));

    expect(useBuildStore.getState().voxels.get(voxelKey(0, 0, 0))?.blockId).toBe(
      'minecraft:birch_planks',
    );
    expect(useBuildStore.getState().voxels.get(voxelKey(1, 0, 0))?.blockId).toBe(
      'minecraft:birch_planks',
    );

    // Restore original requires confirmation modal
    fireEvent.click(screen.getByRole('button', { name: /Restaurar original/i }));
    expect(screen.getByText(/Restaurar construção original\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sim, restaurar/i }));
    expect(useBuildStore.getState().voxels.get(voxelKey(0, 0, 0))?.blockId).toBe(
      'minecraft:oak_planks',
    );
    expect(useBuildStore.getState().hasLocalEdits).toBe(false);
  });
});
