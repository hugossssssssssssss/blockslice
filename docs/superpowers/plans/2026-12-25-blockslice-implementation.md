# BlockSlice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **BlockSlice**, an installable mobile-first offline PWA hosted on GitHub Pages (`hugossssssssssssss/blockslice`) for inspecting and building Minecraft structures layer-by-layer in hybrid 3D + 2D, tracking bilingual materials in stacks of 64, making lightweight local block/palette edits, and publishing new builds straight from Antigravity chat photos via a CLI + dedicated skill.

**Architecture:** React 19 + TypeScript + Tailwind CSS v4 + Zustand manage the mobile UI (library, bilingual materials bottom sheet, checklists, Undo editor, conflict resolution), while direct imperative Three.js renders per-layer shaped voxel geometry and an HTML5 Canvas 2D controller renders the pinch/pan top-down grid — both sharing one procedural 16×16 pixel-art texture cache and a single canonical `shared/block-catalog.json` (~240+ blocks) also used by `scripts/publish-build.mjs` and the `minecraft-blueprint-publisher` Antigravity skill.

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4, Zustand, Three.js, `vite-plugin-pwa` (Workbox), Vitest, `@testing-library/react`, Node.js ESM scripts, `ffmpeg`/`sips`, GitHub Actions → GitHub Pages.

**Spec:** `/Users/hugosilva/.gemini/antigravity/scratch/blockslice/docs/superpowers/specs/2026-12-25-blockslice-design.md`

## Global Constraints

- **Project path & remote:** `/Users/hugosilva/.gemini/antigravity/scratch/blockslice` deployed to public GitHub repo `hugossssssssssssss/blockslice` at `https://hugossssssssssssss.github.io/blockslice/`.
- **Subpath safety:** Vite `base` MUST be `'/blockslice/'`; every fetch for `builds/index.json`, `builds/*.json`, and `builds/images/*` MUST resolve through `resolveAssetUrl()` using `import.meta.env.BASE_URL` (never hardcoded `/builds/...`).
- **Mobile PWA hygiene:** Dark tactical palette (`#0B0E14` bg, `#131822` surface, `#1F2736` elevated, `#10B981` emerald progress, `#38BDF8` sky highlight, `#F59E0B` amber active edit); `100dvh` viewport; `env(safe-area-inset-*)` padding; `touch-action: none` on canvases/sliders; minimum `44×44px` hit targets; `devicePixelRatio` capped at `2`.
- **Coordinate convention:** Internal voxels are 0-indexed (`0 <= x < W`, `0 <= y < H`, `0 <= z < D`); UI displays 1-indexed layers (`Camada 1..H`) and coordinates (`X: 1..W`, `Z: 1..D`). `+X` = East (`e`), `+Z` = South (`s`), `+Y` = Up; `n = -Z`, `w = -X`.
- **Bilingual copy:** UI copy in Portuguese (`pt-BR`); block names display PT-BR primary + English (`EN`) subtitle; search is case- and accent-insensitive across both languages.
- **No external copyrighted assets:** All 16×16 block textures are generated deterministically on offscreen canvases (`NearestFilter`, `SRGBColorSpace`).
- **Strict view-mode safety:** Tapping any block while `editMode === false` MUST only inspect — never mutate build state.

## Review Focus

1. **Remote version update vs local phone edits:** Opening a build whose remote `version` increased while local overrides exist for an older `baseVersion` must NOT silently discard local edits or apply mismatched voxels; it must flag a conflict and let the user choose `Manter minhas edições` or `Carregar nova versão` (tested in Task 2 & Task 6).
2. **Global material swap across different shapes:** Swapping e.g. `minecraft:spruce_stairs` → `minecraft:oak_stairs` must preserve `facing` and `half`, whereas swapping `minecraft:spruce_stairs` → `minecraft:oak_planks` must strip invalid state keys and swapping `minecraft:oak_planks` → `minecraft:spruce_slab` must initialize valid default state `{ half: "bottom" }` (tested in Task 2).
3. **Multi-voxel items (`door`, `bed`) and `double` slabs counting:** Two-block-tall doors (`lower`+`upper`) and two-part beds (`foot`+`head`) must count as `1` item in Total materials (and display cleanly without doubling or vanishing on the upper layer), while `half: "double"` slabs must count as `2` slabs in both Layer and Total views (tested in Task 2).
4. **Unknown / uncataloged `minecraft:*` block IDs at runtime:** Even though `publish-build.mjs` validates strictly by default, `--allow-unknown` or legacy saved edits may contain an unknown block ID; catalog lookup, texture generator, 3D shape builder, 2D Canvas renderer, and search must all degrade to a labeled `?` fallback without throwing (tested in Task 1, Task 3, and Task 8).
5. **Subpath URL resolution & Workbox JSON caching:** Building for `/blockslice/` must produce relative/base-prefixed URLs with `?v=<version>` image cache-busting and configure `NetworkFirst` (3s timeout) for `builds/*.json` so newly pushed builds always surface when online while remaining available offline (tested in Task 1 & Task 9).

---

## File Structure Overview

- `package.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `index.html`, `src/index.css` — build, PWA, Tailwind v4, test config, mobile meta tags & safe-area styles.
- `scripts/generate-catalog.mjs` → `shared/block-catalog.json` — deterministic generator & single canonical source of ~240+ Minecraft blocks.
- `scripts/generate-pwa-icons.mjs` → `public/icons/*.png` — crisp procedural BlockSlice app icons (`192`, `512`, `maskable-512`, `apple-touch-icon-180`).
- `scripts/publish-build.mjs` — blueprint validator, multi-image `.webp` optimizer, `index.json` updater, optional git commit & push.
- `scripts/generate-starter-build.mjs` — deterministic generator for `medieval-cottage` (`11×10×11`) + rendered isometric preview PNG.
- `src/types/blueprint.ts` — shared TypeScript types for catalog, blueprint, voxels, progress, overrides, and editor actions.
- `src/data/assets.ts` — `resolveAssetUrl(relativePath, version?)` subpath-safe URL resolver.
- `src/data/catalog.ts` — canonical catalog loader, `getBlockDef`, `searchBlocks`, `getAllowedStateKeys`, `normalizeStateForBlock`.
- `src/data/blueprint.ts` — `validateBlueprint`, `voxelKey`, `getVoxelsForLayer`, `computeLayerMaterials`, `computeTotalMaterials`, `formatStacks`.
- `src/data/storage.ts` — `localStorage`/IndexedDB-backed progress & edit override store + `hasVersionConflict`.
- `src/state/useBuildStore.ts` — Zustand store for active viewer, slicer, highlight, checklists, Undo stack (max 50), 2D/3D edits, global palette swap, and conflict resolution.
- `src/rendering/textures.ts` — deterministic 16×16 procedural pixel-art generator + Three.js `CanvasTexture` & 2D bitmap/dataURL cache.
- `src/rendering/shapes3d.ts` — Three.js geometry builders for all 14 shapes + neighbor connectivity bitmask helper.
- `src/rendering/Scene3DController.ts` — imperative Three.js scene with per-layer incremental rebuilds, slicing, ghost `Y-1`, highlight emissives, `OrbitControls`, and raycast tap picking.
- `src/rendering/Canvas2DController.ts` — imperative HTML5 Canvas 2D renderer with pan/pinch-zoom, sticky `X/Z` border rulers, `Y-1` ghost underlay, directional/shape glyphs, highlight pulse, and tap picking.
- `src/hooks/useWakeLock.ts`, `src/hooks/useBuildCatalog.ts` — Wake Lock API and network-aware catalog/SW refresh hooks.
- `src/components/` — `LibraryScreen.tsx`, `BuildViewerScreen.tsx`, `Viewport3D.tsx`, `Viewport2D.tsx`, `LayerRail.tsx`, `MaterialsSheet.tsx`, `ReferenceModal.tsx`, `InspectorPill.tsx`, `BlockPickerModal.tsx`, `EditorToolbar2D.tsx`, `EditPopover3D.tsx`.
- `.github/workflows/deploy.yml` — GitHub Actions CI build & GitHub Pages deployment.
- `/Users/hugosilva/.gemini/config/skills/minecraft-blueprint-publisher/SKILL.md` — dedicated Antigravity skill for zero-pause photo → blueprint publishing.

---

### Task 1: Project Scaffold, PWA Config, Shared Block Catalog & Subpath Helpers

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/index.css`
- Create: `scripts/generate-catalog.mjs`, `scripts/generate-pwa-icons.mjs`
- Create: `shared/block-catalog.json` (generated by `scripts/generate-catalog.mjs`)
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/icon-maskable-512.png`, `public/icons/apple-touch-icon.png` (generated)
- Create: `src/types/blueprint.ts`, `src/data/assets.ts`, `src/data/catalog.ts`
- Test: `src/data/__tests__/catalog.test.ts`

**Interfaces:**
- Consumes: none (foundation task)
- Produces:
  - `shared/block-catalog.json`: `{ schemaVersion: 1, blocks: BlockDef[] }` (~240+ entries)
  - `src/types/blueprint.ts`: `BlockShape`, `BlockCategory`, `BlockDef`, `Facing`, `SlabHalf`, `Axis`, `VoxelState`, `VoxelTuple`, `Dimensions`, `BuildSummary`, `BuildIndex`, `Blueprint`, `MaterialEntry`, `BuildProgress`, `LocalEditOverride`
  - `src/data/assets.ts`: `resolveAssetUrl(relativePath: string, version?: number, baseUrl?: string): string`
  - `src/data/catalog.ts`:
    - `BLOCK_CATALOG: readonly BlockDef[]`
    - `BLOCK_CATEGORIES: readonly { id: BlockCategory; labelPt: string }[]`
    - `isKnownBlock(id: string): boolean`
    - `getBlockDef(id: string): BlockDef` (returns defensive `?` fallback when unknown)
    - `searchBlocks(query: string, category?: BlockCategory | 'all'): BlockDef[]`
    - `getAllowedStateKeys(shape: BlockShape): readonly (keyof VoxelState)[]`
    - `getDefaultStateForShape(shape: BlockShape): VoxelState | undefined`
    - `normalizeStateForBlock(blockId: string, prevState?: VoxelState): VoxelState | undefined`

- [ ] **Step 1: Initialize git repo, scaffold Vite + React 19 + TS + Tailwind v4 + Zustand + Three.js + `vite-plugin-pwa` + Vitest**
  - Run `git init -b main` inside `/Users/hugosilva/.gemini/antigravity/scratch/blockslice`.
  - Create `package.json` with scripts: `dev`, `build`, `preview`, `typecheck`, `test`, `generate:catalog`, `generate:icons`, `generate:starter`.
  - Configure `vite.config.ts` with `base: '/blockslice/'` and `VitePWA`:
    - `registerType: 'autoUpdate'`
    - manifest (`name: 'BlockSlice'`, `short_name: 'BlockSlice'`, `display: 'standalone'`, `theme_color: '#0B0E14'`, `background_color: '#0B0E14'`, icons under `icons/...`)
    - Workbox `runtimeCaching`: `NetworkFirst` (`networkTimeoutSeconds: 3`, cache `builds-json`) for `/builds\/.*\.json$/`, and `CacheFirst` (cache `builds-images`) for `/builds\/images\//`.
  - Configure `index.html` with `viewport-fit=cover`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `theme-color="#0B0E14"`, `apple-touch-icon`, and `src/index.css` with dark tactical custom properties, `100dvh`, safe-area utility classes, and `-webkit-tap-highlight-color: transparent`.
  - Run `npm install`.

- [ ] **Step 2: Implement `scripts/generate-catalog.mjs` and `scripts/generate-pwa-icons.mjs` and run them**
  - `scripts/generate-catalog.mjs` deterministically builds `shared/block-catalog.json` (~240–270 blocks) from structured family tables:
    - 9 wood families (`oak`, `spruce`, `birch`, `dark_oak`, `jungle`, `acacia`, `mangrove`, `cherry`, `bamboo`) × planks, log/block, stripped log, stairs, slab, fence, fence_gate, door, trapdoor (accurate PT-BR + EN names and distinct base/accent hex colors).
    - Stone & masonry families (`cobblestone`, `mossy_cobblestone`, `stone`, `smooth_stone`, `stone_bricks`, `mossy_stone_bricks`, `cracked_stone_bricks`, `deepslate`, `cobbled_deepslate`, `deepslate_bricks`, `deepslate_tiles`, `andesite`, `polished_andesite`, `diorite`, `granite`, `bricks`, `mud_bricks`, `sandstone`, `quartz_block`, `blackstone`, `polished_blackstone`, `polished_blackstone_bricks`, `tuff`, `calcite`, `basalt`, `polished_basalt`, `copper_block`, `cut_copper`, `oxidized_cut_copper`) with their applicable cube, stairs, slab, wall variants.
    - Glass & stained glass + glass panes (`clear`, `white`, `light_gray`, `gray`, `black`, `brown`, `blue`, `cyan`).
    - Wool, Concrete, Terracotta, and Carpets (12 core colors).
    - Nature & terrain (`grass_block`, `dirt`, `coarse_dirt`, `sand`, `gravel`, `snow_block`, `oak_leaves`, `spruce_leaves`, `birch_leaves`, `azalea_leaves`, `cherry_leaves`, `moss_block`, `hay_block`, `poppy`, `dandelion`, `fern`, `sweet_berry_bush`).
    - Lighting & utility (`lantern`, `soul_lantern`, `torch`, `glowstone`, `sea_lantern`, `campfire`, `chain`, `iron_bars`, `ladder`, `barrel`, `chest`, `crafting_table`, `furnace`, `bookshelf`, `flower_pot`, `red_bed`, `white_bed`, `blue_bed`).
  - `scripts/generate-pwa-icons.mjs` creates crisp isometric sliced-voxel PNG icons in `public/icons/`.
  - Run `npm run generate:catalog && npm run generate:icons`.

- [ ] **Step 3: Write failing tests in `src/data/__tests__/catalog.test.ts`**

```ts
describe('catalog & asset URLs', () => {
  it('contains >= 240 unique blocks with valid PT-BR/EN names and shapes', () => {
    expect(BLOCK_CATALOG.length).toBeGreaterThanOrEqual(240);
    const ids = new Set(BLOCK_CATALOG.map((b) => b.id));
    expect(ids.size).toBe(BLOCK_CATALOG.length);
    for (const block of BLOCK_CATALOG) {
      expect(block.id).toMatch(/^minecraft:[a-z0-9_]+$/);
      expect(block.namePt.length).toBeGreaterThan(1);
      expect(block.nameEn.length).toBeGreaterThan(1);
    }
  });

  it('includes required families: walls, basalt, beds, copper, plants, all 9 woods', () => {
    for (const id of [
      'minecraft:stone_brick_wall', 'minecraft:deepslate_tile_stairs',
      'minecraft:polished_basalt', 'minecraft:red_bed',
      'minecraft:oxidized_cut_copper_stairs', 'minecraft:poppy',
      'minecraft:cherry_planks', 'minecraft:spruce_fence_gate',
    ]) {
      expect(isKnownBlock(id)).toBe(true);
    }
  });

  it('searches bilingually and accent-insensitively', () => {
    expect(searchBlocks('ardosia').some((b) => b.id === 'minecraft:deepslate_bricks')).toBe(true);
    expect(searchBlocks('spruce stairs').some((b) => b.id === 'minecraft:spruce_stairs')).toBe(true);
  });

  it('returns defensive ? fallback for unknown minecraft:* IDs without throwing', () => {
    const def = getBlockDef('minecraft:future_crystal_block');
    expect(def.isFallback).toBe(true);
    expect(def.shape).toBe('cube');
    expect(def.nameEn).toContain('Future Crystal Block');
  });

  it('resolves subpath asset URLs cleanly with optional cache-busting version', () => {
    expect(resolveAssetUrl('builds/index.json', undefined, '/blockslice/'))
      .toBe('/blockslice/builds/index.json');
    expect(resolveAssetUrl('/builds/images/house-1.webp', 3, '/blockslice/'))
      .toBe('/blockslice/builds/images/house-1.webp?v=3');
  });
});
```

- [ ] **Step 4: Run test to verify it fails**
  - Run: `npx vitest run src/data/__tests__/catalog.test.ts`
  - Expected: FAIL (modules `src/data/catalog.ts` and `src/data/assets.ts` not found).

- [ ] **Step 5: Implement `src/types/blueprint.ts`, `src/data/assets.ts`, and `src/data/catalog.ts`**
  - Define all interfaces cleanly in `src/types/blueprint.ts`.
  - Implement `resolveAssetUrl` normalizing leading/trailing slashes against `baseUrl ?? import.meta.env.BASE_URL`.
  - Implement `catalog.ts` indexing `shared/block-catalog.json` into a `Map<string, BlockDef>`, accent-stripping search (`normalize('NFD').replace(/[\u0300-\u036f]/g, '')`), shape state rules, and deterministic fallback `BlockDef` for unrecognized IDs.

- [ ] **Step 6: Run tests and typecheck to verify pass**
  - Run: `npx vitest run src/data/__tests__/catalog.test.ts && npm run typecheck`
  - Expected: PASS (all 5 tests green, 0 TS errors).

- [ ] **Step 7: Commit**
  - `git add . && git commit -m "feat: scaffold PWA app, canonical block catalog, and subpath helpers"`

---

### Task 2: Blueprint Validation, Materials Aggregation, Local Persistence & Zustand Build Store

**Files:**
- Create: `src/data/blueprint.ts`, `src/data/storage.ts`, `src/state/useBuildStore.ts`
- Test: `src/data/__tests__/blueprint.test.ts`, `src/state/__tests__/useBuildStore.test.ts`

**Interfaces:**
- Consumes: Task 1 (`src/types/blueprint.ts`, `src/data/catalog.ts`)
- Produces:
  - `src/data/blueprint.ts`:
    - `voxelKey(x: number, y: number, z: number): string`
    - `validateBlueprint(raw: unknown, opts?: { allowUnknownBlocks?: boolean }): { ok: true; blueprint: Blueprint; warnings: string[] } | { ok: false; errors: string[] }`
    - `unpackVoxels(bp: Blueprint): Map<string, ResolvedVoxel>` (where `ResolvedVoxel = { x: number; y: number; z: number; blockId: string; state?: VoxelState }`)
    - `packVoxels(voxels: Map<string, ResolvedVoxel>): { palette: string[]; voxels: VoxelTuple[] }`
    - `getVoxelsForLayer(voxels: Map<string, ResolvedVoxel>, y: number): ResolvedVoxel[]`
    - `computeMaterials(voxels: Iterable<ResolvedVoxel>, mode: 'total' | 'layer'): MaterialEntry[]`
    - `formatStacks(count: number, stackSize?: number): { primary: string; total: number }`
  - `src/data/storage.ts`:
    - `loadProgress(buildId: string): BuildProgress`
    - `saveProgress(buildId: string, progress: BuildProgress): void`
    - `loadLocalOverride(buildId: string): LocalEditOverride | null`
    - `saveLocalOverride(buildId: string, override: LocalEditOverride): void`
    - `clearLocalOverride(buildId: string): void`
    - `hasVersionConflict(override: LocalEditOverride | null, remoteVersion: number): boolean`
    - `listEditedBuildIds(): Set<string>`
  - `src/state/useBuildStore.ts`:
    - `useBuildStore` Zustand store exposing active blueprint, `voxels: Map<string, ResolvedVoxel>`, `dirtyLayers: Set<number>`, `currentY`, `viewMode`, `sliceMode`, `ghost2D`, `highlightedBlockId`, `inspectedVoxelKey`, `editMode`, `activeTool` (`'place' | 'rotate' | 'eyedropper' | 'erase'`), `activeBrushId`, `undoStack` (max 50), `versionConflict`, `progress`, and actions (`loadBuild`, `setCurrentY`, `setViewMode`, `setSliceMode`, `toggleGhost2D`, `toggleHighlight`, `setInspectedVoxel`, `setEditMode`, `setActiveTool`, `setActiveBrush`, `applyCellEdit`, `rotateVoxelAt`, `replaceVoxelAt`, `eraseVoxelAt`, `swapMaterialGlobal`, `undo`, `restoreOriginal`, `toggleLayerCompleted`, `toggleMaterialCollected`, `resolveVersionConflict`).

- [ ] **Step 1: Write failing tests in `src/data/__tests__/blueprint.test.ts` and `src/state/__tests__/useBuildStore.test.ts`**
  - `blueprint.test.ts` asserts:
    - Rejects duplicate `(x, y, z)`, out-of-bounds coordinates, out-of-range palette indices, and uncataloged IDs unless `allowUnknownBlocks: true`.
    - **Review Focus #3 (Doors, Beds, Double Slabs):**
      - 2-tall door (`part: 'lower'` at `y=1` + `part: 'upper'` at `y=2`) counts as `1` in `computeMaterials(all, 'total')`; on `y=1` counts `1`, and on `y=2` (`computeMaterials(layer2, 'layer')`) counts `1` with note/flag `continuation` or normal layer reminder so Hugo still sees the door spans into layer 2 without ever doubling Total.
      - 2-part bed (`foot` + `head`) counts as `1` in Total.
      - Double slab (`half: 'double'`) counts as `2` slabs in both `'total'` and `'layer'`.
    - `formatStacks(38, 64)` → `{ primary: '38', total: 38 }`; `formatStacks(142, 64)` → `{ primary: '2×64 + 14', total: 142 }`; `formatStacks(128, 64)` → `{ primary: '2×64', total: 128 }`; `formatStacks(20, 16)` → `{ primary: '1×16 + 4', total: 20 }`.
  - `useBuildStore.test.ts` asserts:
    - **Review Focus #1 (Remote version conflict):** Loading remote `version: 2` when `localStorage` holds an override with `baseVersion: 1` sets `versionConflict = { localBaseVersion: 1, remoteVersion: 2 }` and preserves local voxels until resolved via `resolveVersionConflict('keep-local' | 'use-remote')`.
    - **Review Focus #2 (Global swap state compatibility):** `swapMaterialGlobal('minecraft:spruce_stairs', 'minecraft:oak_stairs')` preserves `{ facing: 'n', half: 'top' }`; `swapMaterialGlobal('minecraft:spruce_stairs', 'minecraft:oak_planks')` strips `facing`/`half` to `undefined`; `swapMaterialGlobal('minecraft:oak_planks', 'minecraft:spruce_slab')` sets `{ half: 'bottom' }`.
    - Single `undo()` reverts the entire global swap atomically; undo stack caps at 50 entries; `restoreOriginal()` resets voxels to remote blueprint and clears local override.
    - Calling `applyCellEdit` when `editMode === false` is a no-op (strict view-mode safety).

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/data/__tests__/blueprint.test.ts src/state/__tests__/useBuildStore.test.ts`
  - Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `src/data/blueprint.ts`, `src/data/storage.ts`, and `src/state/useBuildStore.ts`**
  - Implement strict validation, voxel packing/unpacking, material counting with multi-part (`door`/`bed`) and `double` slab handling, stack formatting, resilient JSON persistence under `blockslice:progress:<id>` and `blockslice:override:<id>`, and the Zustand store with `dirtyLayers` tracking for incremental 3D rebuilds.

- [ ] **Step 4: Run tests and typecheck to verify pass**
  - Run: `npx vitest run src/data/__tests__/ src/state/__tests__/ && npm run typecheck`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/data/ src/state/ && git commit -m "feat: add blueprint validator, materials aggregator, storage, and build store"`

---

### Task 3: Procedural 16×16 Pixel-Art Texture Engine & Swatch Cache

**Files:**
- Create: `src/rendering/textures.ts`
- Test: `src/rendering/__tests__/textures.test.ts`

**Interfaces:**
- Consumes: Task 1 (`src/data/catalog.ts`, `src/types/blueprint.ts`)
- Produces:
  - `src/rendering/textures.ts`:
    - `export type FaceKey = 'top' | 'side' | 'bottom'`
    - `generateFacePixels(blockDef: BlockDef, face: FaceKey): Uint8ClampedArray` (length `16 * 16 * 4`, pure RGBA pixel array — testable in Node/jsdom without WebGL!)
    - `class TextureLibrary`:
      - `getFaceCanvas(blockId: string, face?: FaceKey): HTMLCanvasElement`
      - `getThreeMaterialSet(blockId: string): THREE.MeshLambertMaterial[]` (6-face array or single material using `NearestFilter`, `SRGBColorSpace`, `transparent`/`alphaTest` for glass/leaves/cross)
      - `getSwatchDataUrl(blockId: string): string`
      - `dispose(): void`
    - `getSharedTextureLibrary(): TextureLibrary`

- [ ] **Step 1: Write failing tests in `src/rendering/__tests__/textures.test.ts`**

```ts
describe('procedural 16x16 texture engine', () => {
  it('generates deterministic 16x16 RGBA buffers for every catalog block', () => {
    const a = generateFacePixels(getBlockDef('minecraft:spruce_planks'), 'side');
    const b = generateFacePixels(getBlockDef('minecraft:spruce_planks'), 'side');
    expect(a.length).toBe(16 * 16 * 4);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('produces visually distinct pixel signatures for similar woods and stones', () => {
    const oak = generateFacePixels(getBlockDef('minecraft:oak_planks'), 'side');
    const spruce = generateFacePixels(getBlockDef('minecraft:spruce_planks'), 'side');
    const darkOak = generateFacePixels(getBlockDef('minecraft:dark_oak_planks'), 'side');
    expect(meanRgbDistance(oak, spruce)).toBeGreaterThan(25);
    expect(meanRgbDistance(spruce, darkOak)).toBeGreaterThan(20);
  });

  it('distinguishes top vs side faces on logs and grass blocks', () => {
    const logTop = generateFacePixels(getBlockDef('minecraft:oak_log'), 'top');
    const logSide = generateFacePixels(getBlockDef('minecraft:oak_log'), 'side');
    expect(Array.from(logTop)).not.toEqual(Array.from(logSide));
    const grassTop = generateFacePixels(getBlockDef('minecraft:grass_block'), 'top');
    const grassSide = generateFacePixels(getBlockDef('minecraft:grass_block'), 'side');
    expect(Array.from(grassTop)).not.toEqual(Array.from(grassSide));
  });

  it('renders transparent interior pixels on glass blocks and ? fallback on unknown IDs', () => {
    const glass = generateFacePixels(getBlockDef('minecraft:glass'), 'side');
    expect(glass[(8 * 16 + 8) * 4 + 3]).toBeLessThan(120); // semi-transparent center
    const unknown = generateFacePixels(getBlockDef('minecraft:nonexistent_xyz'), 'side');
    expect(unknown.length).toBe(16 * 16 * 4);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/rendering/__tests__/textures.test.ts`
  - Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/rendering/textures.ts`**
  - Implement deterministic PRNG (`mulberry32` seeded from `blockDef.id + face`) and recognizable 16×16 pixel-art painters for every pattern type (`planks`, `log_side`, `log_top`, `stripped_log`, `cobble`, `stone`, `stone_bricks`, `bricks`, `deepslate_bricks`, `deepslate_tiles`, `glass`, `leaves`, `grass_top`, `grass_side`, `dirt`, `sand`, `wool`, `concrete`, `terracotta`, `copper`, `basalt`, `lantern`, `torch`, `campfire`, `crafting`, `furnace`, `bookshelf`, `barrel`, `chest`, `bed`, `flower`, `chain`, `iron_bars`, `ladder`, `unknown`).
  - Wrap pixel arrays into `TextureLibrary` producing cached `HTMLCanvasElement`, `THREE.CanvasTexture` (`magFilter = THREE.NearestFilter`, `minFilter = THREE.NearestFilter`, `colorSpace = THREE.SRGBColorSpace`), and dataURL swatches.

- [ ] **Step 4: Run tests and typecheck to verify pass**
  - Run: `npx vitest run src/rendering/__tests__/textures.test.ts && npm run typecheck`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/rendering/textures.ts src/rendering/__tests__/textures.test.ts && git commit -m "feat: add deterministic 16x16 procedural pixel-art texture engine"`

---

### Task 4: Direct Three.js 3D Voxel Engine & `Viewport3D`

**Files:**
- Create: `src/rendering/shapes3d.ts`, `src/rendering/Scene3DController.ts`, `src/components/Viewport3D.tsx`
- Test: `src/rendering/__tests__/shapes3d.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3 (`src/types/blueprint.ts`, `src/data/catalog.ts`, `src/rendering/textures.ts`, `src/state/useBuildStore.ts`)
- Produces:
  - `src/rendering/shapes3d.ts`:
    - `export interface NeighborMask { n: boolean; s: boolean; e: boolean; w: boolean }`
    - `computeNeighborMask(voxels: Map<string, ResolvedVoxel>, x: number, y: number, z: number, shape: BlockShape): NeighborMask`
    - `buildVoxelMeshGroup(voxel: ResolvedVoxel, def: BlockDef, neighbors: NeighborMask, textures: TextureLibrary): THREE.Object3D`
    - `getLayerVisibilityMode(layerY: number, currentY: number, sliceMode: 'accumulated' | 'layer' | 'full'): 'active' | 'below' | 'ghost' | 'hidden'`
  - `src/rendering/Scene3DController.ts`:
    - `class Scene3DController`:
      - `constructor(container: HTMLElement, callbacks: { onVoxelTap: (key: string | null, clientPos: { x: number; y: number }) => void })`
      - `setDimensions(dims: Dimensions): void`
      - `syncVoxels(voxels: Map<string, ResolvedVoxel>, dirtyLayers?: Set<number>): void`
      - `setSliceState(currentY: number, sliceMode: 'accumulated' | 'layer' | 'full', highlightedBlockId: string | null): void`
      - `setCameraPreset(preset: 'iso' | 'front' | 'top' | 'reset'): void`
      - `resize(): void`
      - `dispose(): void`
  - `src/components/Viewport3D.tsx`: React component mounting `Scene3DController` + floating camera preset pills (`Iso`, `Frente`, `Topo`, `Reset`).

- [ ] **Step 1: Write failing tests in `src/rendering/__tests__/shapes3d.test.ts`**
  - Assert `buildVoxelMeshGroup` builds valid non-empty geometry within unit cube bounds `[-0.5..0.5]` for all 14 shapes (`cube`, `slab` bottom/top/double, `stairs` N/S/E/W + top/bottom, `pillar` x/y/z, `fence`, `fence_gate`, `wall`, `pane`, `door`, `trapdoor`, `lantern` standing/hanging, `torch`, `carpet`, `bed`, `cross`) and unknown fallback.
  - Assert `computeNeighborMask` connects fences/walls/panes to adjacent solid cubes and same-type connectors while ignoring air and torches.
  - Assert `getLayerVisibilityMode`:
    - In `'accumulated'` with `currentY = 4`: `y = 4 → 'active'`, `y = 2 → 'below'`, `y = 5 → 'hidden'`.
    - In `'layer'` with `currentY = 4`: `y = 4 → 'active'`, `y = 3 → 'ghost'`, `y = 2 → 'hidden'`, `y = 5 → 'hidden'`.
    - In `'full'`: every layer `→ 'active'`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/rendering/__tests__/shapes3d.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/rendering/shapes3d.ts`, `src/rendering/Scene3DController.ts`, and `src/components/Viewport3D.tsx`**
  - `shapes3d.ts`: compose accurate sub-boxes/planes per shape (2-box L-step stairs rotated by `facing` & flipped on `half === 'top'`; bottom/top/double slabs; auto-connected fence/wall/pane arms; axis-rotated pillars; doors/trapdoors/lanterns/torches/cross plants). Tag every mesh's `userData` with `{ voxelKey, blockId, layerY }` for instant raycasting and highlight styling.
  - `Scene3DController.ts`: manage `WebGLRenderer` (`antialias: true`, `pixelRatio <= 2`, dark `#0B0E14` clear color), balanced studio lights, ground grid + `N/S/L/O` markers, per-layer `THREE.Group` map rebuilt incrementally on `dirtyLayers`, translucent ghost material clone (`opacity: 0.22`) for `Y-1` in `layer` mode, sky-blue (`#38BDF8`) emissive highlight + dim non-matching blocks when `highlightedBlockId` is set, mobile `OrbitControls` with `< 8px` tap threshold, and full GPU disposal on unmount.
  - `Viewport3D.tsx`: bind store slices and route voxel taps to either `setInspectedVoxel` (View mode) or 3D quick-edit popover state (Edit mode).

- [ ] **Step 4: Run tests and typecheck to verify pass**
  - Run: `npx vitest run src/rendering/__tests__/shapes3d.test.ts && npm run typecheck`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/rendering/shapes3d.ts src/rendering/Scene3DController.ts src/components/Viewport3D.tsx src/rendering/__tests__/shapes3d.test.ts && git commit -m "feat: implement direct Three.js 3D voxel viewer with layer slicing and highlights"`

---

### Task 5: Interactive 2D Top-Down Layer Grid (`Canvas2DController` & `Viewport2D`)

**Files:**
- Create: `src/rendering/canvas2dMath.ts`, `src/rendering/Canvas2DController.ts`, `src/components/Viewport2D.tsx`
- Test: `src/rendering/__tests__/canvas2dMath.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3 (`src/types/blueprint.ts`, `src/data/catalog.ts`, `src/rendering/textures.ts`, `src/state/useBuildStore.ts`)
- Produces:
  - `src/rendering/canvas2dMath.ts`:
    - `export interface Camera2D { offsetX: number; offsetY: number; cellSize: number }`
    - `fitGridToViewport(gridW: number, gridD: number, viewW: number, viewH: number, rulerSize: number): Camera2D`
    - `screenToCell(screenX: number, screenY: number, cam: Camera2D, rulerSize: number, gridW: number, gridD: number): { x: number; z: number } | null`
    - `zoomCameraAtPoint(cam: Camera2D, factor: number, focalX: number, focalY: number, rulerSize: number): Camera2D`
    - `getCellGlyph(def: BlockDef, state?: VoxelState): { arrow?: 'n' | 's' | 'e' | 'w'; badge?: string; footprint?: 'full' | 'thin-x' | 'thin-z' | 'center' }`
  - `src/rendering/Canvas2DController.ts`:
    - `class Canvas2DController` managing DPR-scaled `<canvas>`, pointer pan, 2-finger pinch zoom, wheel zoom, double-tap fit, sticky `X (1..W)` and `Z (1..D)` border rulers, optional `Y-1` ghost outline, 16×16 crisp tile rendering, vector shape/direction glyphs, animated highlight border for `highlightedBlockId`, and `onCellTap(x: number, z: number)`.
  - `src/components/Viewport2D.tsx`: React component mounting `Canvas2DController` + floating `Centralizar` fit button.

- [ ] **Step 1: Write failing tests in `src/rendering/__tests__/canvas2dMath.test.ts`**
  - Assert `fitGridToViewport(11, 11, 390, 500, 28)` centers the grid inside the non-ruler viewport with positive clamped `cellSize`.
  - Assert `screenToCell` returns `null` inside the ruler strip (`screenX < 28` or `screenY < 28`) and outside `[0..gridW-1, 0..gridD-1]`, and returns exact integer `(x, z)` inside the grid.
  - Assert `zoomCameraAtPoint` keeps the world point under `(focalX, focalY)` invariant (within `1e-6`) across zoom-in and zoom-out while clamping `cellSize` to `[14, 96]`.
  - Assert `getCellGlyph`:
    - Inverted north stair (`{ facing: 'n', half: 'top' }`) → `{ arrow: 'n', badge: '⌃', footprint: 'full' }`.
    - Top slab → `{ badge: '▀', footprint: 'full' }`, bottom slab → `{ badge: '▄' }`, double slab → `{ badge: '=' }`.
    - Horizontal log (`axis: 'x'`) → `{ badge: '↔' }`; (`axis: 'z'`) → `{ badge: '↕' }`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/rendering/__tests__/canvas2dMath.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/rendering/canvas2dMath.ts`, `src/rendering/Canvas2DController.ts`, and `src/components/Viewport2D.tsx`**
  - Implement crisp `imageSmoothingEnabled = false` tile rendering from `TextureLibrary.getFaceCanvas(blockId, 'top')`, sticky rulers pinned to top/left canvas edges, translucent `Y-1` dashed footprint underlay when `ghost2D` is true, pulsing `#38BDF8` highlight border on matching blocks (dimming non-matching cells), and active selected cell border.
  - Wire `Viewport2D.tsx` to inspect cells in View mode and invoke `applyCellEdit(x, z)` in Edit mode.

- [ ] **Step 4: Run tests and typecheck to verify pass**
  - Run: `npx vitest run src/rendering/__tests__/canvas2dMath.test.ts && npm run typecheck`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/rendering/canvas2dMath.ts src/rendering/Canvas2DController.ts src/components/Viewport2D.tsx src/rendering/__tests__/canvas2dMath.test.ts && git commit -m "feat: add interactive 2D top-down layer grid with rulers and directional glyphs"`

---

### Task 6: Mobile UI — Library, Build Viewer Shell, Layer Rail, Reference Modal & Materials Bottom Sheet

**Files:**
- Create: `src/hooks/useWakeLock.ts`, `src/hooks/useBuildCatalog.ts`
- Create: `src/components/LibraryScreen.tsx`, `src/components/ReferenceModal.tsx`, `src/components/LayerRail.tsx`, `src/components/MaterialsSheet.tsx`, `src/components/InspectorPill.tsx`, `src/components/BuildViewerScreen.tsx`
- Modify: `src/App.tsx`, `src/main.tsx`
- Test: `src/components/__tests__/ViewerUI.test.tsx`

**Interfaces:**
- Consumes: Tasks 1–5 (`src/data/assets.ts`, `src/data/catalog.ts`, `src/data/blueprint.ts`, `src/data/storage.ts`, `src/state/useBuildStore.ts`, `Viewport3D`, `Viewport2D`)
- Produces:
  - `useWakeLock(): { supported: boolean; active: boolean; toggle: () => Promise<void> }`
  - `useBuildCatalog(): { builds: BuildSummary[]; loading: boolean; refreshing: boolean; error: string | null; offline: boolean; refresh: () => Promise<void> }`
  - `LibraryScreen`, `BuildViewerScreen`, `MaterialsSheet` (accepts optional `onRequestGlobalSwap?: (blockId: string) => void` for Task 7), `ReferenceModal`, `LayerRail`, `InspectorPill`.
  - Complete working browse → view → slice → inspect → checklist → reference photo experience.

- [ ] **Step 1: Write failing UI tests in `src/components/__tests__/ViewerUI.test.tsx`**
  - Test `MaterialsSheet`:
    - Switches between `Camada atual` and `Construção inteira`, rendering formatted stacks (`2×64 + 14`) and both PT-BR + EN block names.
    - Filters materials via bilingual search (`"spruce"` and `"pinheiro"` both match) and hides checked items when `Ocultar coletados` is enabled.
    - Clicking a material row calls `toggleHighlight(blockId)` and clicking its checkbox calls `toggleMaterialCollected(blockId)` without triggering highlight.
  - Test `ReferenceModal`:
    - Single image hides thumbnail strip; multiple images (`['a.webp', 'b.webp']`) render clickable thumbnail switcher buttons that swap the active `<img>` src cleanly.
  - Test `LibraryScreen`:
    - Displays build cards with dimensions, block count, computed layer completion progress (`3 / 10 camadas`), and `Editado` badge when local edits exist.
  - Test `BuildViewerScreen` remote version conflict banner (**Review Focus #1**):
    - When `versionConflict` is non-null, renders both `Manter minhas edições` and `Carregar nova versão` buttons and invokes `resolveVersionConflict`.

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/components/__tests__/ViewerUI.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement hooks and all mobile UI components + `src/App.tsx`**
  - `useWakeLock.ts`: requests `navigator.wakeLock.request('screen')`, re-acquires on `document.visibilitychange === 'visible'` when active, releases cleanly on unmount.
  - `useBuildCatalog.ts`: fetches `resolveAssetUrl('builds/index.json')` with `{ cache: 'no-cache' }` on manual refresh, tracks `navigator.onLine`, triggers `navigator.serviceWorker?.getRegistration().then(r => r?.update())` on refresh and `visibilitychange`.
  - `LibraryScreen.tsx`: Dark tactical header with `BlockSlice`, `Atualizar`, offline pill, install banner (`beforeinstallprompt` on Android + discreet iOS Safari "Compartilhar → Tela de Início" tip dismissible in localStorage), card grid with cover `resolveAssetUrl(b.referenceImages[0], b.version)`.
  - `ReferenceModal.tsx`: full-screen dark modal, zoom toggle/pinch-zoom container, `reconstructionNotes` caption, and tap-to-switch thumbnail pills below when `referenceImages.length > 1`.
  - `LayerRail.tsx`: right-edge thumb bar (`touch-action: none`) with `+`, `−`, vertical range slider (`1..H`), and `✓` emerald toggle (`navigator.vibrate?.(10)`).
  - `MaterialsSheet.tsx`: smooth 3-snap draggable bottom sheet (`collapsed`, `half`, `full`), handle bar showing `Camada X/Y · N blocos` + active highlight clear chip, tabs `Camada atual` | `Construção inteira`, bilingual search, `Ocultar coletados`, and optional `[⇄ Trocar]` button when `editMode` is ON.
  - `BuildViewerScreen.tsx` & `App.tsx`: hash-based route (`#/build/<slug>`) so reloading inside a build on GitHub Pages never 404s; loads `<slug>.json` via `resolveAssetUrl`, handles version conflict dialog, wires `Viewport3D`/`Viewport2D`, `LayerRail`, `InspectorPill`, `ReferenceModal`, and `MaterialsSheet`.

- [ ] **Step 4: Run tests and typecheck to verify pass**
  - Run: `npx vitest run src/components/__tests__/ViewerUI.test.tsx && npm run typecheck`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/hooks/ src/components/ src/App.tsx src/main.tsx && git commit -m "feat: build mobile dark UI library, layer rail, materials sheet, and reference modal"`

---

### Task 7: Lightweight Mobile Editor (2D Toolbar, 3D Quick Popover, Bilingual Block Picker & Global Material Swap)

**Files:**
- Create: `src/components/BlockPickerModal.tsx`, `src/components/EditorToolbar2D.tsx`, `src/components/EditPopover3D.tsx`
- Modify: `src/components/BuildViewerScreen.tsx`, `src/components/MaterialsSheet.tsx`
- Test: `src/components/__tests__/EditorUI.test.tsx`

**Interfaces:**
- Consumes: Tasks 1–6 (`src/data/catalog.ts`, `src/rendering/textures.ts`, `src/state/useBuildStore.ts`, `BuildViewerScreen`, `MaterialsSheet`)
- Produces:
  - `BlockPickerModal({ open, title, selectedBlockId, onSelect, onClose })` — searchable PT-BR/EN modal grouped by `BLOCK_CATEGORIES` with 16×16 swatches + recent blocks strip.
  - `EditorToolbar2D` — bottom bar shown when `editMode && viewMode === '2d'` with active brush swatch button, `Colocar`, `Girar`, `Conta-gotas`, `Apagar`, and shortcut button to open `MaterialsSheet`.
  - `EditPopover3D` — compact floating card shown when tapping an existing block in `editMode && viewMode === '3d'` with `Trocar bloco`, `Girar/Inverter`, and `Apagar`.
  - Full integration into `BuildViewerScreen` (amber Edit header chrome with `Desfazer` + `Restaurar original` confirmation modal) and `MaterialsSheet` (`[⇄ Trocar]` global swap trigger).

- [ ] **Step 1: Write failing tests in `src/components/__tests__/EditorUI.test.tsx`**
  - Test `BlockPickerModal`: searches `"escada pinheiro"` and `"oak door"`, selects a block, closes modal.
  - Test Edit mode flow:
    - Toggling `Editar` switches header state to edit mode (`Desfazer` & `Restaurar` visible); in 2D shows `EditorToolbar2D` tools (`Colocar`, `Girar`, `Conta-gotas`, `Apagar`).
    - Clicking `[⇄ Trocar]` on a material row in `MaterialsSheet` opens `BlockPickerModal`, picking target block replaces all occurrences across layers, updates material counts live, and clicking `Desfazer` restores previous counts.
    - Clicking `Restaurar` requires confirmation before calling `restoreOriginal()`.

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/components/__tests__/EditorUI.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `BlockPickerModal.tsx`, `EditorToolbar2D.tsx`, `EditPopover3D.tsx`, and wire into `BuildViewerScreen.tsx` & `MaterialsSheet.tsx`**
  - Keep casual viewing completely clean: none of the editor controls appear until `Editar` is toggled ON; turning `Editar` ON shifts top chrome accent to `#F59E0B` so mode state is unmistakable.
  - Preserve compatible `facing`/`half`/`axis` states automatically when swapping blocks via `EditPopover3D` or Global Swap.

- [ ] **Step 4: Run full test suite and typecheck**
  - Run: `npx vitest run && npm run typecheck`
  - Expected: PASS (all unit + component tests green).

- [ ] **Step 5: Commit**
  - `git add src/components/ && git commit -m "feat: add opt-in mobile editor, bilingual block picker, and global material swap"`

---

### Task 8: Publisher CLI (`publish-build.mjs`), Starter Build (`medieval-cottage`), GitHub Actions & Antigravity Skill

**Files:**
- Create: `scripts/publish-build.mjs`, `scripts/generate-starter-build.mjs`, `.github/workflows/deploy.yml`
- Create: `public/builds/index.json`, `public/builds/medieval-cottage.json`, `public/builds/images/medieval-cottage-1.webp` (generated via CLI)
- Create: `/Users/hugosilva/.gemini/config/skills/minecraft-blueprint-publisher/SKILL.md`
- Test: `scripts/__tests__/publish-build.test.ts`

**Interfaces:**
- Consumes: `shared/block-catalog.json`, `public/builds/` schema from Task 1–2
- Produces:
  - `scripts/publish-build.mjs` CLI:
    - `node scripts/publish-build.mjs --blueprint <path.json> --image <img1> [--image <img2> ...] [--allow-unknown] [--push] [--dry-run] [--out-dir <dir>]`
    - Also exports `publishBuild(options)` for direct unit testing!
  - Validated starter build `public/builds/medieval-cottage.json` + `public/builds/images/medieval-cottage-1.webp` + `public/builds/index.json`.
  - `.github/workflows/deploy.yml` (Node 22, `npm ci`, `npm run build`, `actions/upload-pages-artifact` + `actions/deploy-pages`).
  - `/Users/hugosilva/.gemini/config/skills/minecraft-blueprint-publisher/SKILL.md` encoding Hugo's exact zero-pause photo → voxel blueprint → `publish-build.mjs --push` workflow.

- [ ] **Step 1: Write failing tests in `scripts/__tests__/publish-build.test.ts`**
  - Using a temp output directory (`os.tmpdir()`):
    - Rejects blueprint containing uncataloged block ID by default (`throw` / non-zero exit), and succeeds with warnings when `allowUnknown: true` (**Review Focus #4**).
    - Rejects duplicate `(x, y, z)` voxel coordinates and out-of-bounds coordinates.
    - Converts 2 input PNG images via `--image` into `<slug>-1.webp` and `<slug>-2.webp`, writes normalized `<slug>.json`, and creates `index.json` with `version: 1`, exact `totalBlocks` (respecting 2-tall doors & double slabs), and `referenceImages: ['builds/images/<slug>-1.webp', 'builds/images/<slug>-2.webp']`.
    - Re-publishing the same slug increments `version` to `2` and keeps `index.json` sorted newest-first without duplicating the entry.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run scripts/__tests__/publish-build.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `scripts/publish-build.mjs`, `scripts/generate-starter-build.mjs`, `.github/workflows/deploy.yml`, and the Antigravity Skill**
  - `publish-build.mjs`: loads `shared/block-catalog.json`, validates schema strictly, resizes/converts images to `.webp` (max 1024px wide) via `ffmpeg` (`-vf "scale='min(1024,iw)':-2" -c:v libwebp -quality 82`), writes `<slug>.json` + updates `index.json`, and runs `git add public/builds && git commit && git push origin main` when `--push` is passed.
  - `generate-starter-build.mjs`: builds an authentic, airtight `11×10×11` **Casa Medieval de Sobrevivência (`medieval-cottage`)** with cobblestone foundation, spruce floor, oak log pillars, calcite & plank walls, glass panes, 2-tall spruce door, slab porch + hanging lantern, gabled directional spruce stair roof + inverted overhang stairs + ridge slabs, and stone brick chimney + campfire; renders an isometric shaded reference PNG using pure Node PNG/SVG→ffmpeg so the cover card and `[📷]` modal look sharp out of the box; then runs `publish-build.mjs` to write `public/builds/`.
  - `.github/workflows/deploy.yml`: official GitHub Pages deploy workflow on push to `main`.
  - Write `~/.gemini/config/skills/minecraft-blueprint-publisher/SKILL.md` with clear trigger rules, reference to `shared/block-catalog.json`, voxel reconstruction rubric (footprint proportions, real Minecraft shapes, coherent symmetrical back side, floors/roof, no unrequested interior furniture), zero-pause `publish-build.mjs --push` execution, and concise Portuguese reply template.

- [ ] **Step 4: Run starter generator and all tests**
  - Run: `npm run generate:starter && npx vitest run && npm run typecheck`
  - Expected: `medieval-cottage` generated & strictly validated, all tests PASS.

- [ ] **Step 5: Commit**
  - `git add scripts/ public/builds/ .github/ && git commit -m "feat: add publisher CLI, starter medieval cottage build, and GitHub Pages workflow"`

---

### Task 9: Production Build, Mobile Browser Visual QA & Live GitHub Pages Deployment

**Files:**
- Verify: `dist/` production bundle, `dist/manifest.webmanifest`, `dist/sw.js`
- Deploy: GitHub repo `hugossssssssssssss/blockslice` + GitHub Pages live URL

**Interfaces:**
- Consumes: All Tasks 1–8
- Produces: Verified production PWA live at `https://hugossssssssssssss.github.io/blockslice/`.

- [ ] **Step 1: Run full verification suite & production build**
  - Run: `npm test && npm run typecheck && npm run build`
  - Verify `dist/manifest.webmanifest` has `start_url` / `scope` under `/blockslice/`, `dist/sw.js` contains the `NetworkFirst` rule for `builds/*.json` (**Review Focus #5**), and `dist/builds/medieval-cottage.json` + `dist/builds/images/medieval-cottage-1.webp` exist.

- [ ] **Step 2: Visual & functional mobile QA in local preview (`390×844` mobile viewport)**
  - Start `npm run preview -- --port 4173 --strictPort` (daemon/background) and verify via browser subagent (at mobile viewport `390×844`):
    1. Library screen loads `Casa Medieval de Sobrevivência` with reference image, dimensions, block count, zero console errors.
    2. Build Viewer opens in 3D mode, renders the cottage cleanly, layer slider changes `Y` smoothly, `Só camada` shows ghost `Y-1`.
    3. Switching to 2D mode renders crisp 16×16 tiles, sticky `X/Z` rulers, and directional stair arrows.
    4. Materials bottom sheet displays packs of 64, bilingual names, `Camada atual` vs `Construção inteira`, checkbox toggles, and row tap highlights matching blocks.
    5. Reference modal `[📷]` opens the reference image cleanly.
    6. Toggling `Editar` activates amber chrome, allows editing a cell in 2D and performing a Global Material Swap, updates counts live, and `Desfazer` / `Restaurar` work cleanly.
  - Stop preview server after QA passes (fix any visual or layout issues found before proceeding).

- [ ] **Step 3: Create public GitHub repo `hugossssssssssssss/blockslice`, push `main`, and enable GitHub Pages**
  - Run:
    ```bash
    gh repo create hugossssssssssssss/blockslice --public --source=. --remote=origin --push
    gh api --method POST repos/hugossssssssssssss/blockslice/pages -f build_type=workflow || \
    gh api --method PUT repos/hugossssssssssssss/blockslice/pages -f build_type=workflow
    ```
  - Watch the GitHub Actions deploy workflow (`gh run watch`) until green.

- [ ] **Step 4: Verify live GitHub Pages URL & PWA assets**
  - Confirm `https://hugossssssssssssss.github.io/blockslice/`, `https://hugossssssssssssss.github.io/blockslice/manifest.webmanifest`, and `https://hugossssssssssssss.github.io/blockslice/builds/index.json` all return HTTP 200 with valid JSON/HTML.
  - Report final live URL + install instructions for iPhone/Android + recommendation to set `/Users/hugosilva/.gemini/antigravity/scratch/blockslice` as workspace.
