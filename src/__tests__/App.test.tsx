import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { gzipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { clearMemoryLocalBuildsForTest } from '../data/localBuilds';
import { encodeNbt, type NbtTag } from '../data/nbt';
import { useBuildStore } from '../state/useBuildStore';
import type { Blueprint, BuildIndex } from '../types/blueprint';

vi.mock('../components/Viewport3D', () => ({
  Viewport3D: () => <div data-testid="mock-viewport-3d" />,
}));
vi.mock('../components/Viewport2D', () => ({
  Viewport2D: () => <div data-testid="mock-viewport-2d" />,
}));

const INDEX_DATA: BuildIndex = {
  schemaVersion: 1,
  updatedAt: '2026-12-25T20:00:00Z',
  builds: [
    {
      id: 'cottage',
      slug: 'cottage',
      title: 'Casa Teste',
      version: 1,
      createdAt: '2026-12-25T20:00:00Z',
      dimensions: { x: 4, y: 4, z: 4 },
      totalBlocks: 1,
      layerCount: 4,
      referenceImages: ['builds/images/cottage-1.webp'],
    },
  ],
};

const BP_DATA: Blueprint = {
  schemaVersion: 1,
  id: 'cottage',
  slug: 'cottage',
  title: 'Casa Teste',
  version: 1,
  createdAt: '2026-12-25T20:00:00Z',
  dimensions: { x: 4, y: 4, z: 4 },
  referenceImages: ['builds/images/cottage-1.webp'],
  palette: ['minecraft:cobblestone'],
  voxels: [[0, 0, 0, 0]],
};

describe('App catalog refresh & JSON URL caching (Issues #2 & #6)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearMemoryLocalBuildsForTest();
    window.location.hash = '#/build/cottage';
    useBuildStore.getState().resetStore();
  });

  it('fetches blueprint JSON without ?v= and keeps 2D mode & edit state across visibilitychange refresh', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes('index.json') ? INDEX_DATA : BP_DATA;
      return {
        ok: true,
        status: 200,
        json: async () => body,
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    await waitFor(() => expect(screen.getByText('Casa Teste')).toBeInTheDocument());

    // Verify blueprint JSON was fetched WITHOUT ?v= query param (Issue #6)
    const bpUrls = fetchMock.mock.calls
      .map((c) => String(c[0]))
      .filter((u) => u.includes('cottage.json'));
    expect(bpUrls.length).toBeGreaterThan(0);
    for (const u of bpUrls) {
      expect(u).not.toContain('?v=');
    }

    // Switch to 2D mode & enter Edit mode & highlight a block
    fireEvent.click(screen.getByRole('button', { name: '2D' }));
    fireEvent.click(screen.getByRole('button', { name: /Editar/i }));
    useBuildStore.getState().toggleHighlight('minecraft:cobblestone');

    // Simulate returning from Minecraft on phone (visibilitychange -> catalog background refresh)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((r) => setTimeout(r, 20));
    });

    // Viewer must stay mounted in 2D + Edit mode + Highlight intact (Issue #2)
    expect(useBuildStore.getState().viewMode).toBe('2d');
    expect(useBuildStore.getState().editMode).toBe(true);
    expect(useBuildStore.getState().highlightedBlockId).toBe('minecraft:cobblestone');

    vi.unstubAllGlobals();
  });

  it('imports a .nbt schematic from the library screen and opens it directly in the viewer', async () => {
    window.location.hash = '';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => INDEX_DATA,
    })) as unknown as typeof fetch;
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByText('Casa Teste')).toBeInTheDocument());

    const nbtTag: NbtTag = {
      type: 'compound',
      value: {
        size: { type: 'list', itemType: 'int', value: [2, 2, 2] },
        palette: {
          type: 'list',
          itemType: 'compound',
          value: [
            { Name: { type: 'string', value: 'minecraft:clay' } },
            { Name: { type: 'string', value: 'minecraft:red_mushroom_block' } },
          ],
        },
        blocks: {
          type: 'list',
          itemType: 'compound',
          value: [
            { pos: { type: 'list', itemType: 'int', value: [0, 0, 0] }, state: { type: 'int', value: 0 } },
            { pos: { type: 'list', itemType: 'int', value: [1, 1, 1] }, state: { type: 'int', value: 1 } },
          ],
        },
      },
    };
    const gz = gzipSync(encodeNbt('', nbtTag));
    const file = new File([gz], 'castelo_exato.nbt', { type: 'application/octet-stream' });
    // jsdom File.prototype.arrayBuffer polyfill safety
    if (typeof file.arrayBuffer !== 'function') {
      Object.defineProperty(file, 'arrayBuffer', {
        value: async () => gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.byteLength),
      });
    }

    const input = screen.getByLabelText(/Importar arquivo schematic/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText('Castelo Exato')).toBeInTheDocument());
    expect(useBuildStore.getState().blueprint?.slug).toBe('local-castelo-exato');
    expect(useBuildStore.getState().voxels.size).toBe(2);

    vi.unstubAllGlobals();
  });
});
