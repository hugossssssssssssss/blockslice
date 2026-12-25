import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MaterialsSheet } from '../MaterialsSheet';
import { ReferenceModal } from '../ReferenceModal';
import { LibraryScreen } from '../LibraryScreen';
import { BuildViewerScreen } from '../BuildViewerScreen';
import { useBuildStore } from '../../state/useBuildStore';
import { saveLocalOverride, saveProgress } from '../../data/storage';
import type { Blueprint, BuildSummary } from '../../types/blueprint';

vi.mock('../Viewport3D', () => ({
  Viewport3D: () => <div data-testid="mock-viewport-3d" />,
}));

vi.mock('../Viewport2D', () => ({
  Viewport2D: () => <div data-testid="mock-viewport-2d" />,
}));

function makeLargeBlueprint(): Blueprint {
  const voxels: Blueprint['voxels'] = [];
  // 142 spruce stairs across layers 0..2, plus 6 cobblestone on layer 0
  let placed = 0;
  for (let y = 0; y < 3 && placed < 142; y++) {
    for (let z = 0; z < 8 && placed < 142; z++) {
      for (let x = 0; x < 8 && placed < 142; x++) {
        voxels.push([x, y, z, 0, { facing: 'n', half: 'bottom' }]);
        placed++;
      }
    }
  }
  for (let x = 0; x < 6; x++) {
    voxels.push([x, 0, 8, 1]);
  }
  return {
    schemaVersion: 1,
    id: 'nordic-house',
    slug: 'nordic-house',
    title: 'Casa Nórdica',
    version: 2,
    createdAt: '2026-12-25T20:00:00Z',
    dimensions: { x: 9, y: 10, z: 9 },
    referenceImages: ['builds/images/nordic-1.webp', 'builds/images/nordic-2.webp'],
    reconstructionNotes: 'Verso simétrico.',
    palette: ['minecraft:spruce_stairs', 'minecraft:cobblestone'],
    voxels,
  };
}

describe('ViewerUI components', () => {
  beforeEach(() => {
    localStorage.clear();
    useBuildStore.getState().resetStore();
  });

  it('MaterialsSheet switches Layer vs Total, searches bilingually, collects items, and highlights rows', () => {
    useBuildStore.getState().loadBuild(makeLargeBlueprint());
    render(<MaterialsSheet initialSnap="half" />);

    // Default tab: Camada atual (Y=0 has 64 spruce stairs + 6 cobble)
    expect(screen.getByText('Escadas de Pinheiro')).toBeInTheDocument();
    expect(screen.getByText('Spruce Stairs')).toBeInTheDocument();
    expect(screen.getByText('1×64')).toBeInTheDocument();

    // Switch to Construção inteira -> 142 spruce stairs = 2×64 + 14
    fireEvent.click(screen.getByRole('button', { name: /Construção inteira/i }));
    expect(screen.getByText('2×64 + 14')).toBeInTheDocument();

    // Bilingual search: "cobble" matches Pedregulho
    const search = screen.getByPlaceholderText(/Buscar bloco/i);
    fireEvent.change(search, { target: { value: 'cobble' } });
    expect(screen.getByText('Pedregulho')).toBeInTheDocument();
    expect(screen.queryByText('Escadas de Pinheiro')).not.toBeInTheDocument();

    // Clear search, tap row to highlight
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(screen.getByText('Pedregulho'));
    expect(useBuildStore.getState().highlightedBlockId).toBe('minecraft:cobblestone');

    // Click collect checkbox without clearing highlight, then hide collected
    const checkbox = screen.getByLabelText(/Marcar Pedregulho como coletado/i);
    fireEvent.click(checkbox);
    expect(useBuildStore.getState().progress.collectedMaterials['minecraft:cobblestone']).toBe(
      true,
    );
    expect(useBuildStore.getState().highlightedBlockId).toBe('minecraft:cobblestone');

    fireEvent.click(screen.getByRole('button', { name: /Ocultar coletados/i }));
    expect(screen.queryByText('Pedregulho')).not.toBeInTheDocument();
  });

  it('ReferenceModal hides thumbnails for 1 image and switches cleanly for multiple images', () => {
    const { rerender } = render(
      <ReferenceModal
        open
        title="Casa"
        version={1}
        images={['builds/images/only-1.webp']}
        onClose={() => {}}
      />,
    );
    expect(screen.queryAllByRole('button', { name: /Foto \d+/i })).toHaveLength(0);

    rerender(
      <ReferenceModal
        open
        title="Casa"
        version={2}
        images={['builds/images/a-1.webp', 'builds/images/a-2.webp']}
        notes="Verso simétrico."
        onClose={() => {}}
      />,
    );
    const thumb2 = screen.getByRole('button', { name: /Foto 2/i });
    fireEvent.click(thumb2);
    const mainImg = screen.getByAltText(/Referência 2 de Casa/i) as HTMLImageElement;
    expect(mainImg.src).toContain('builds/images/a-2.webp?v=2');
  });

  it('LibraryScreen renders progress and Edited badge from local storage', () => {
    saveProgress('nordic-house', {
      currentY: 2,
      completedLayers: [0, 1, 2],
      collectedMaterials: {},
    });
    saveLocalOverride('nordic-house', {
      buildId: 'nordic-house',
      baseVersion: 2,
      updatedAt: '2026-12-25T21:00:00Z',
      palette: ['minecraft:stone'],
      voxels: [[0, 0, 0, 0]],
    });

    const builds: BuildSummary[] = [
      {
        id: 'nordic-house',
        slug: 'nordic-house',
        title: 'Casa Nórdica',
        version: 2,
        createdAt: '2026-12-25T20:00:00Z',
        dimensions: { x: 9, y: 10, z: 9 },
        totalBlocks: 148,
        layerCount: 10,
        referenceImages: ['builds/images/nordic-1.webp'],
        summary: 'Telhado inclinado',
      },
    ];

    render(
      <LibraryScreen
        builds={builds}
        loading={false}
        refreshing={false}
        error={null}
        offline={false}
        onRefresh={async () => {}}
        onSelectBuild={() => {}}
      />,
    );

    expect(screen.getByText('Casa Nórdica')).toBeInTheDocument();
    expect(screen.getByText('3 / 10 camadas')).toBeInTheDocument();
    expect(screen.getByText('Editado')).toBeInTheDocument();
  });

  it('BuildViewerScreen displays remote version conflict banner and resolves choice', () => {
    saveLocalOverride('nordic-house', {
      buildId: 'nordic-house',
      baseVersion: 1,
      updatedAt: '2026-12-25T20:10:00Z',
      palette: ['minecraft:stone'],
      voxels: [[0, 0, 0, 0]],
    });
    useBuildStore.getState().loadBuild(makeLargeBlueprint());

    render(<BuildViewerScreen onBack={() => {}} />);

    expect(screen.getByText(/Nova versão disponível/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Carregar nova versão/i }));
    expect(useBuildStore.getState().versionConflict).toBeNull();
    expect(useBuildStore.getState().hasLocalEdits).toBe(false);
  });

  it('positions InspectorPill at top-3 and preserves safe-area collapsed sheet height (Issues #4, #7, #12)', () => {
    useBuildStore.getState().loadBuild(makeLargeBlueprint());
    useBuildStore.getState().setInspectedVoxel('0,0,0');
    const { container } = render(<BuildViewerScreen onBack={() => {}} />);

    const inspector = screen.getByLabelText(/Fechar inspetor/i).closest('div');
    expect(inspector?.className).toContain('top-3');
    expect(inspector?.className).not.toContain('top-28');

    const sheet = screen.getByRole('region', { name: /Lista de materiais/i });
    expect(sheet.className).toContain('env(safe-area-inset-bottom');
    const handle = container.querySelector('[data-testid="sheet-drag-handle"]');
    expect(handle).not.toBeNull();
    expect((handle as HTMLElement).style.touchAction).toBe('none');
  });
});
