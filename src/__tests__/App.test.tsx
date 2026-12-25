import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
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
});
